"use client";

import { useState } from "react";
import Link from "next/link";
import { AuthError } from "@/components/app/auth-card";
import { PasswordField } from "@/components/app/password-field";
import { Button } from "@/components/ui/button";
import { passwordHint, minimumPasswordLength } from "@/lib/account-password";

export function ResetPasswordForm() {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);

  if (saved)
    return (
      <p role="status">
        Password updated.{" "}
        <Link href="/login" className="underline">
          Back to sign in
        </Link>
      </p>
    );
  return (
    <form
      method="post"
      className="space-y-3"
      onSubmit={async (event) => {
        event.preventDefault();
        if (busy) return;
        const form = new FormData(event.currentTarget);
        if (form.get("password") !== form.get("confirm")) {
          setError("The passwords do not match.");
          return;
        }
        setBusy(true);
        setError("");
        try {
          const response = await fetch("/auth/password/recover", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ password: form.get("password") }),
          });
          if (!response.ok) throw new Error((await response.json()).error);
          setSaved(true);
        } catch (failure) {
          setError(
            failure instanceof Error
              ? failure.message
              : "Could not save the new password.",
          );
        } finally {
          setBusy(false);
        }
      }}
    >
      <label className="block">
        New password
        <PasswordField
          name="password"
          autoComplete="new-password"
          minLength={minimumPasswordLength}
          maxLength={72}
          required
        />
      </label>
      <label className="block">
        Confirm password
        <PasswordField
          name="confirm"
          autoComplete="new-password"
          minLength={minimumPasswordLength}
          maxLength={72}
          required
        />
      </label>
      <p className="text-sm text-[var(--muted)]">{passwordHint}</p>
      {error && <AuthError>{error}</AuthError>}
      <Button disabled={busy} className="w-full">
        {busy ? "Saving…" : "Save new password"}
      </Button>
    </form>
  );
}
