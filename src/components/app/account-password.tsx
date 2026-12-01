"use client";

import { useId, useState, type FormEvent } from "react";
import { AuthError } from "@/components/app/auth-card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  minimumPasswordLength,
  passwordHint,
  validAccountPassword,
} from "@/lib/account-password";

export function AccountPassword({ email }: { email: string }) {
  const title = useId();
  const hint = useId();
  const [busy, setBusy] = useState<"save" | "send_code" | null>(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [needsCode, setNeedsCode] = useState(false);
  const [needsCurrentPassword, setNeedsCurrentPassword] = useState(false);

  async function submit(action: "save" | "send_code", form?: HTMLFormElement) {
    const values = form ? new FormData(form) : undefined;
    setError("");
    setMessage("");
    const password = String(values?.get("password") ?? "");
    if (action === "save") {
      if (!validAccountPassword(password)) {
        setError(passwordHint);
        return;
      }
      if (password !== values?.get("confirmation")) {
        setError("The passwords must match.");
        return;
      }
    }
    const nonce = values?.get("nonce");
    const currentPassword = values?.get("currentPassword");
    setBusy(action);
    try {
      const response = await fetch("/auth/password/update", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          action === "save"
            ? {
                action,
                password,
                ...(nonce ? { nonce: String(nonce).trim() } : {}),
                ...(currentPassword ? { currentPassword } : {}),
              }
            : { action },
        ),
      });
      const result = await response.json();
      if (!response.ok) {
        if (result.field === "nonce") setNeedsCode(true);
        if (result.field === "currentPassword") setNeedsCurrentPassword(true);
        setError(result.error);
        return;
      }
      if (action === "send_code") {
        setMessage("Verification code sent. Check your email.");
      } else {
        form?.reset();
        setNeedsCode(false);
        setNeedsCurrentPassword(false);
        setMessage(
          "Password saved. You can now sign in with your email and password.",
        );
      }
    } catch {
      setError("Could not complete the request. Please try again.");
    } finally {
      setBusy(null);
    }
  }

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void submit("save", event.currentTarget);
  }

  return (
    <section className="os-card p-5 md:p-6" aria-labelledby={title}>
      <h2 className="font-semibold" id={title}>
        Set or change password
      </h2>
      <p className="mt-1 text-sm text-[var(--muted)]">
        Sign in with the same email and a Collabio password.
      </p>
      <form method="post" className="mt-4 space-y-3" onSubmit={save}>
        <label className="block text-sm font-medium">
          Account email
          <Input
            name="email"
            type="email"
            autoComplete="username"
            value={email}
            readOnly
            className="mt-1"
          />
        </label>
        {needsCurrentPassword && (
          <label className="block text-sm font-medium">
            Current password
            <Input
              name="currentPassword"
              type="password"
              autoComplete="current-password"
              className="mt-1"
              required
              maxLength={256}
            />
          </label>
        )}
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block text-sm font-medium">
            New password
            <Input
              name="password"
              type="password"
              autoComplete="new-password"
              aria-describedby={hint}
              className="mt-1"
              required
              minLength={minimumPasswordLength}
              maxLength={72}
            />
          </label>
          <label className="block text-sm font-medium">
            Confirm new password
            <Input
              name="confirmation"
              type="password"
              autoComplete="new-password"
              className="mt-1"
              required
              minLength={minimumPasswordLength}
              maxLength={72}
            />
          </label>
        </div>
        <p id={hint} className="text-xs text-[var(--muted)]">
          Use at least {minimumPasswordLength} characters.
        </p>
        {needsCode && (
          <div className="flex flex-wrap items-end gap-2">
            <label className="grow text-sm font-medium">
              Verification code
              <Input
                name="nonce"
                inputMode="numeric"
                autoComplete="one-time-code"
                className="mt-1"
                required
                maxLength={128}
              />
            </label>
            <Button
              type="button"
              variant="outline"
              disabled={busy !== null}
              onClick={() => void submit("send_code")}
            >
              {busy === "send_code" ? "Sending…" : "Send verification code"}
            </Button>
          </div>
        )}
        {error && <AuthError>{error}</AuthError>}
        {message && (
          <p role="status" className="text-sm text-[var(--green)]">
            {message}
          </p>
        )}
        <Button type="submit" disabled={busy !== null}>
          {busy === "save" ? "Saving…" : "Save password"}
        </Button>
      </form>
    </section>
  );
}
