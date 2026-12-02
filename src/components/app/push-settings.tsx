"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { defaultPushPreferences, pushEvents } from "@/lib/push-preferences";

const labels = {
  new_request: "New request",
  status_change: "Status change on my requests",
  chat_message: "New chat message",
};

async function send(body: object) {
  const response = await fetch("/api/push", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error);
}

export function PushSettings({ userId }: { userId: string }) {
  const [publicKey, setPublicKey] = useState<string | null>();
  const [registered, setRegistered] = useState(false);
  const [supported, setSupported] = useState(false);
  const [standaloneRequired, setStandaloneRequired] = useState(false);
  const [timezone, setTimezone] = useState("Asia/Karachi");
  const [preferences, setPreferences] = useState(defaultPushPreferences);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const key = "collabio:push:" + userId;

  useEffect(() => {
    setSupported(
      "serviceWorker" in navigator &&
        "PushManager" in window &&
        "Notification" in window,
    );
    const apple =
      /iPhone|iPad|iPod/.test(navigator.userAgent) ||
      (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    setStandaloneRequired(
      apple && !matchMedia("(display-mode: standalone)").matches,
    );
    try {
      setRegistered(
        localStorage.getItem(key) === "on" &&
          "Notification" in window &&
          Notification.permission === "granted",
      );
    } catch {
      /* Optional. */
    }
    const abort = new AbortController();
    void fetch("/api/push", { signal: abort.signal })
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error);
        setPublicKey(data.publicKey);
        if (data.preferences) setPreferences(data.preferences);
        if (data.timezone) setTimezone(data.timezone);
      })
      .catch((failure: Error) => {
        if (!abort.signal.aborted) setError(failure.message);
      });
    return () => abort.abort();
  }, [key]);

  async function toggle() {
    setNotice("");
    setError("");
    setBusy(true);
    try {
      if (!publicKey || !supported) return;
      if (!registered && (await Notification.requestPermission()) !== "granted")
        throw new Error("Allow notifications in this browser to turn them on.");
      const worker = await navigator.serviceWorker.register("/sw.js");
      const activeWorker = worker.active
        ? worker
        : await Promise.race([
            navigator.serviceWorker.ready,
            new Promise<never>((_, reject) =>
              setTimeout(
                () =>
                  reject(
                    new Error("Try again after the app finishes installing."),
                  ),
                7000,
              ),
            ),
          ]);
      const current = await activeWorker.pushManager.getSubscription();
      if (registered) {
        if (current) {
          await send({ action: "unsubscribe", endpoint: current.endpoint });
          await current.unsubscribe();
        }
      } else {
        const binary = atob(
          publicKey
            .replaceAll("-", "+")
            .replaceAll("_", "/")
            .padEnd(Math.ceil(publicKey.length / 4) * 4, "="),
        );
        const subscription =
          current ??
          (await activeWorker.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: Uint8Array.from(binary, (character) =>
              character.charCodeAt(0),
            ),
          }));
        const { endpoint, keys } = subscription.toJSON();
        await send({ action: "subscribe", endpoint, keys });
      }
      try {
        localStorage.setItem(key, registered ? "off" : "on");
      } catch {
        /* Optional. */
      }
      setRegistered(!registered);
      setNotice(
        registered
          ? "Notifications turned off on this device."
          : "Notifications enabled on this device.",
      );
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : "Could not change device notifications.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="os-card space-y-3 p-4">
      <h2 className="font-semibold">Notifications on this device</h2>
      {error && (
        <p role="alert" className="text-sm">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="text-sm">
          {notice}
        </p>
      )}
      {publicKey === undefined && !error && (
        <p
          role="status"
          className="h-7 animate-pulse rounded bg-[var(--canvas)] motion-reduce:animate-none"
          aria-label="Loading device notifications"
        />
      )}
      {publicKey === null && (
        <p className="text-sm">
          Device notifications are unavailable. An admin can set
          VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY and VAPID_SUBJECT in Vercel →
          Project Settings → Environment Variables.
        </p>
      )}
      {publicKey && standaloneRequired && (
        <p className="text-sm">
          On iPhone or iPad with iOS 16.4 or later, add Collabio to your Home
          Screen and open it from there.
        </p>
      )}
      {publicKey && !standaloneRequired && !supported && (
        <p className="text-sm">
          This browser does not support device notifications.
        </p>
      )}
      {publicKey && supported && !standaloneRequired && (
        <>
          <Button
            type="button"
            variant="outline"
            role="switch"
            aria-checked={registered}
            disabled={busy}
            onClick={() => void toggle()}
          >
            {registered ? "Turn off on this device" : "Turn on on this device"}
          </Button>
          <form
            className="grid gap-2 sm:grid-cols-2"
            onSubmit={async (event) => {
              event.preventDefault();
              setBusy(true);
              setError("");
              setNotice("");
              try {
                await send({ ...preferences, action: "settings" });
                setNotice("Notification preferences saved.");
              } catch (failure) {
                setError(
                  failure instanceof Error
                    ? failure.message
                    : "Could not save preferences.",
                );
              } finally {
                setBusy(false);
              }
            }}
          >
            {pushEvents.map((event) => (
              <label key={event} className="flex gap-2 sm:col-span-2">
                <input
                  type="checkbox"
                  checked={preferences[event]}
                  onChange={(change) =>
                    setPreferences({
                      ...preferences,
                      [event]: change.target.checked,
                    })
                  }
                />
                {labels[event]}
              </label>
            ))}
            <label>
              Quiet hours start
              <Input
                type="time"
                value={preferences.quiet_start}
                onChange={(event) =>
                  setPreferences({
                    ...preferences,
                    quiet_start: event.target.value,
                  })
                }
              />
            </label>
            <label>
              Quiet hours end
              <Input
                type="time"
                value={preferences.quiet_end}
                onChange={(event) =>
                  setPreferences({
                    ...preferences,
                    quiet_end: event.target.value,
                  })
                }
              />
            </label>
            <p className="text-sm text-[var(--muted)] sm:col-span-2">
              Quiet hours use {timezone} and apply to all your devices.
            </p>
            <div>
              <Button variant="outline" disabled={busy}>
                Save notification preferences
              </Button>
            </div>
          </form>
        </>
      )}
    </section>
  );
}
