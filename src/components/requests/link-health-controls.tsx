"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/app/toast";
import { linkCheckExplanation } from "@/lib/live-link-review";
import { linkLabel, linkLabels, type LinkHealth } from "@/lib/link-health";

type Entry = {
  id: string;
  checked_at: string;
  result: string;
  http_status: number | null;
  error_code: string | null;
};

export function LinkHealthBadge({
  health,
  waiting = false,
}: {
  health?: LinkHealth | null;
  waiting?: boolean;
}) {
  const tone = health?.removed_at
    ? "bg-[var(--danger-bg)] text-[var(--red)]"
    : health?.link_status === "verified"
      ? "bg-[var(--success-bg)] text-[var(--green)]"
      : "bg-[var(--canvas)] text-[var(--muted)]";
  return (
    <div className="flex flex-wrap gap-1 text-xs">
      <span
        className={`rounded-full px-2 py-1 ${tone}`}
        title={
          health?.last_checked_at
            ? `Last checked ${new Date(health.last_checked_at).toLocaleString("en-PK", { timeZone: "Asia/Karachi" })}`
            : undefined
        }
      >
        {waiting ? "No page URL to check yet" : linkLabel(health)}
      </span>
      {health?.noindex && (
        <span className="rounded-full bg-[var(--warning-bg)] px-2 py-1">
          Page is noindex
        </span>
      )}
      {health?.canonical_url && (
        <span
          className="rounded-full bg-[var(--warning-bg)] px-2 py-1"
          title={health.canonical_url}
        >
          Canonical differs
        </span>
      )}
      {health?.auto_detected_live && (
        <span className="rounded-full bg-[var(--success-bg)] px-2 py-1">
          Auto-detected
        </span>
      )}
    </div>
  );
}

export async function checkRequestLink(id: string) {
  const response = await fetch("/api/link-checks", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id, action: "check" }),
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error);
  return {
    health: data.health as LinkHealth | undefined,
    message:
      data.check?.result === "unverifiable" || data.check?.error
        ? linkCheckExplanation(data.check.error, data.check.httpStatus)
        : data.health
          ? linkLabel(data.health)
          : "Check finished.",
  };
}

export function CheckLinkButton({
  id,
  onChecked,
  label = "Check now",
}: {
  id: string;
  label?: string;
  onChecked: (health: LinkHealth) => void;
}) {
  const [checking, setChecking] = useState(false);
  const notify = useToast();
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      disabled={checking}
      onClick={async () => {
        setChecking(true);
        try {
          const { health, message } = await checkRequestLink(id);
          if (health) onChecked(health);
          notify(message);
        } catch (error) {
          notify(
            error instanceof Error ? error.message : "Check failed.",
            "error",
          );
        } finally {
          setChecking(false);
        }
      }}
    >
      {checking ? "Checking…" : label}
    </Button>
  );
}

export function LinkHistory({
  id,
  initial,
  waiting,
}: {
  id: string;
  initial?: LinkHealth | null;
  waiting: boolean;
}) {
  const [health, setHealth] = useState(initial);
  const [entries, setEntries] = useState<Entry[] | null>(null);
  const [admin, setAdmin] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function load() {
    setBusy(true);
    try {
      const response = await fetch(`/api/link-checks?id=${id}`, {
        cache: "no-store",
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      setHealth(data.health);
      setEntries(data.history ?? []);
      setAdmin(data.admin);
      setError("");
    } catch (error) {
      setError(
        error instanceof Error
          ? error.message
          : "Could not load check history.",
      );
    } finally {
      setBusy(false);
    }
  }
  async function apply(action: string) {
    setBusy(true);
    try {
      const response = await fetch("/api/link-checks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, action }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      if (data.health) setHealth(data.health);
      await load();
    } catch (error) {
      setError(
        error instanceof Error
          ? error.message
          : "Could not update link health.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <section
      className="space-y-2 rounded-xl border border-[var(--border)] p-3"
      aria-label="Link health"
    >
      <h3 className="text-sm font-semibold">Link health</h3>
      <LinkHealthBadge health={health} waiting={waiting} />
      <div className="flex flex-wrap gap-2">
        <CheckLinkButton
          id={id}
          onChecked={(next) => {
            setHealth(next);
            if (entries) void load();
          }}
        />
        <Button
          type="button"
          variant="ghost"
          size="sm"
          disabled={busy}
          onClick={() => void load()}
        >
          {busy
            ? "Loading…"
            : entries
              ? "Refresh history"
              : "Show check history"}
        </Button>
      </div>
      {error && (
        <p role="alert" className="text-sm text-[var(--red)]">
          {error}
        </p>
      )}
      {admin && (
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={busy}
            onClick={() =>
              void apply(health?.ignore_link_check ? "resume" : "pause")
            }
          >
            {health?.ignore_link_check
              ? "Resume checking"
              : "Don't check this link"}
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={busy}
            onClick={() => void apply("verify")}
          >
            Verify manually
          </Button>
          {!!health?.consecutive_not_found && !health.removal_alerted_at && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={busy}
              onClick={() => {
                if (
                  window.confirm(
                    "Mark this link removed and notify both participants?",
                  )
                )
                  void apply("confirm_removed");
              }}
            >
              Confirm removed &amp; notify
            </Button>
          )}
          {health?.auto_detected_live && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={busy}
              onClick={() => void apply("undo")}
            >
              Undo auto-Live
            </Button>
          )}
        </div>
      )}
      {entries &&
        (entries.length ? (
          <ul className="max-h-56 space-y-2 overflow-auto text-xs">
            {entries.map((entry) => (
              <li key={entry.id}>
                {new Date(entry.checked_at).toLocaleString("en-PK", {
                  timeZone: "Asia/Karachi",
                })}{" "}
                · {linkLabels[entry.result] ?? entry.result}
                {entry.http_status ? ` · HTTP ${entry.http_status}` : ""}{" "}
                {entry.error_code
                  ? ` · ${entry.error_code.replaceAll("_", " ")}`
                  : ""}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-xs">No checks yet.</p>
        ))}
    </section>
  );
}
