"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Brand } from "@/components/app/brand";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";

type Preview = {
  number: number;
  anchor: string;
  label: string;
  needsUrl: boolean;
  needsReason: boolean;
};

export default function EmailActionConfirmation() {
  const [token, setToken] = useState("");
  const [item, setItem] = useState<Preview>();
  const [error, setError] = useState("");
  const [href, setHref] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const value = location.hash.slice(1);
    const controller = new AbortController();
    setToken(value);
    fetch("/api/request-action", {
      method: "POST",
      signal: controller.signal,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mode: "preview", token: value }),
    })
      .then(async (response) => {
        const data = await response.json();
        if (response.ok) setItem(data);
        else setError(data.error);
      })
      .catch(() => {
        if (!controller.signal.aborted)
          setError("This link is no longer valid.");
      });
    return () => controller.abort();
  }, []);
  return (
    <section className="os-card w-full max-w-md space-y-4 p-6 sm:p-8">
      <Brand />
      <h1 className="text-2xl font-semibold">Confirm request action</h1>
      {href ? (
        <p role="status">
          Request updated.{" "}
          <Link href={href} className="underline">
            Open in Collabio
          </Link>
        </p>
      ) : !item ? (
        error ? (
          <p role="alert" className="text-sm text-[var(--red)]">
            {error}
          </p>
        ) : (
          <div
            role="status"
            aria-label="Checking your link"
            className="h-10 rounded-lg bg-[var(--border)] motion-safe:animate-pulse"
          />
        )
      ) : (
        <form
          className="space-y-3"
          onSubmit={async (event) => {
            event.preventDefault();
            const form = new FormData(event.currentTarget);
            setBusy(true);
            setError("");
            try {
              const response = await fetch("/api/request-action", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  ...Object.fromEntries(form),
                  token,
                  mode: "confirm",
                }),
              });
              const data = await response.json();
              if (response.ok) {
                history.replaceState(null, "", location.pathname);
                setHref(data.href);
              } else setError(data.error);
            } catch {
              setError("Could not confirm. Try again.");
            } finally {
              setBusy(false);
            }
          }}
        >
          <p>
            Request #{item.number}
            {item.anchor ? ` · ${item.anchor}` : ""}
          </p>
          {item.needsReason && (
            <label className="block">
              Rejection reason{" "}
              <Textarea name="reason" required maxLength={2000} />
            </label>
          )}
          {item.needsUrl && (
            <label className="block">
              Published article URL <Input name="liveUrl" type="url" required />
            </label>
          )}
          {error && <p role="alert">{error}</p>}
          <Button disabled={busy}>
            {busy ? "Confirming…" : `Confirm: ${item.label}`}
          </Button>
        </form>
      )}
    </section>
  );
}
