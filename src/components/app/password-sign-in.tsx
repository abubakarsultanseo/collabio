"use client";

import { useState, type FormEvent } from "react";
import { AuthError } from "@/components/app/auth-card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export function PasswordSignIn({ next }: { next: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setError("");
    setBusy(true);
    try {
      const response = await fetch("/auth/password/sign-in", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: form.get("email"),
          password: form.get("password"),
          next,
        }),
      });
      const result = await response.json();
      if (!response.ok) {
        setError(result.error);
        return;
      }
      window.location.assign(result.next);
    } catch {
      setError("Could not sign in. Please try again.");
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
      <label className="block text-sm font-medium">
        Password
        <Input
          name="password"
          type="password"
          autoComplete="current-password"
          className="mt-1"
          required
          maxLength={256}
        />
      </label>
      {error && <AuthError>{error}</AuthError>}
      <Button type="submit" className="w-full" disabled={busy}>
        {busy ? "Signing in…" : "Sign in with email"}
      </Button>
    </form>
  );
}
