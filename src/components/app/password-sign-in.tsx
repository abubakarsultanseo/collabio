"use client";

import { useState, type FormEvent } from "react";
import { AuthError } from "@/components/app/auth-card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

import { PasswordField } from "@/components/app/password-field";

export function PasswordSignIn({
  next,
  startForgot = false,
}: {
  next: string;
  startForgot?: boolean;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [forgot, setForgot] = useState(startForgot);
  const [notice, setNotice] = useState("");

  function changeMode() {
    setForgot((value) => !value);
    setError("");
    setNotice("");
  }

  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = new FormData(event.currentTarget);
    setError("");
    setBusy(true);
    try {
      const response = await fetch(
        forgot ? "/auth/password/forgot" : "/auth/password/sign-in",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            email: form.get("email"),
            ...(!forgot && { password: form.get("password"), next }),
          }),
        },
      );
      const result = await response.json();
      if (!response.ok) {
        setError(result.error);
        return;
      }
      if (forgot) {
        setNotice(
          "If this email has access, you will receive a reset link. Open it in this same browser.",
        );
        return;
      }
      window.location.assign(result.next);
    } catch {
      setError(
        forgot
          ? "Could not request a reset link. Try again."
          : "Could not sign in. Please try again.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      method="post"
      aria-label="Email and password sign-in"
      className="space-y-3"
      onSubmit={signIn}
    >
      <label className="block text-sm font-medium">
        Email
        <Input
          name="email"
          type="email"
          autoComplete="username"
          className="mt-1"
          required
          maxLength={254}
        />
      </label>
      {!forgot && (
        <label className="block text-sm font-medium">
          Password
          <PasswordField
            name="password"
            autoComplete="current-password"
            className="mt-1"
            required
            maxLength={256}
          />
        </label>
      )}
      {error && <AuthError>{error}</AuthError>}
      {notice && (
        <p role="status" className="text-sm">
          {notice}
        </p>
      )}
      <Button type="submit" className="w-full" disabled={busy}>
        {forgot
          ? busy
            ? "Sending…"
            : "Send reset link"
          : busy
            ? "Signing in…"
            : "Sign in with email"}
      </Button>
      <Button
        type="button"
        variant="ghost"
        className="w-full"
        disabled={busy}
        onClick={changeMode}
      >
        {forgot ? "Back to email sign-in" : "Forgot password?"}
      </Button>
    </form>
  );
}
