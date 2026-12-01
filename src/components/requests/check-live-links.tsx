"use client";

import Link from "next/link";
import { RefreshCw } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import type {
  LiveLinkReviewBatch,
  LiveLinkReviewRow,
} from "@/lib/live-link-review";

export function CheckLiveLinks({
  partner,
  partnerName,
  direction,
  onFinish,
  renderTrigger,
}: {
  partner: string;
  partnerName: string;
  direction: "sent" | "received";
  onFinish: () => void;
  renderTrigger?: (start: () => void) => ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [complete, setComplete] = useState(false);
  const [error, setError] = useState("");
  const [rows, setRows] = useState<LiveLinkReviewRow[]>([]);
  const [total, setTotal] = useState<number>();
  const network = useRef<AbortController | null>(null);
  const cursor = useRef<string | null>(null);

  useEffect(() => () => network.current?.abort(), []);

  async function scan(resume = false) {
    if (network.current) return;
    const controller = new AbortController();
    network.current = controller;
    setOpen(true);
    setBusy(true);
    setComplete(false);
    setError("");
    if (!resume) {
      cursor.current = null;
      setRows([]);
      setTotal(undefined);
    }
    try {
      do {
        const request = new AbortController();
        const cancel = () => request.abort();
        controller.signal.addEventListener("abort", cancel, { once: true });
        const timeout = window.setTimeout(cancel, 65_000);
        try {
          const response = await fetch("/api/link-checks/live", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              partner,
              direction,
              cursor: cursor.current,
            }),
            signal: request.signal,
          });
          const data: LiveLinkReviewBatch & { error?: string } =
            await response.json();
          if (controller.signal.aborted) return;
          if (!response.ok)
            throw new Error(data.error ?? "Could not check live links.");
          if (data.total !== undefined) setTotal(data.total);
          setRows((current) => [...current, ...data.rows]);
          cursor.current = data.next;
        } finally {
          window.clearTimeout(timeout);
          controller.signal.removeEventListener("abort", cancel);
        }
      } while (cursor.current && !controller.signal.aborted);
      if (!controller.signal.aborted) setComplete(true);
    } catch (reason) {
      if (!controller.signal.aborted) {
        setError(
          reason instanceof Error && reason.name !== "AbortError"
            ? reason.message
            : "The check took too long to respond.",
        );
      }
    } finally {
      if (network.current === controller) network.current = null;
      if (!controller.signal.aborted) {
        setBusy(false);
        onFinish();
      }
    }
  }

  const verified = rows.filter((row) => row.finding === "verified");
  const missing = rows.filter((row) => row.finding === "missing");
  const unavailable = rows.filter((row) => row.finding === "unverifiable");

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!busy) setOpen(next);
      }}
    >
      {renderTrigger ? (
        renderTrigger(() => void scan())
      ) : (
        <DialogTrigger asChild>
          <Button type="button" variant="outline" onClick={() => void scan()}>
            <RefreshCw size={16} aria-hidden /> Check Live Links
          </Button>
        </DialogTrigger>
      )}
      <DialogContent
        title="Live Link Check"
        description={`${partnerName} · ${direction === "sent" ? "Sent" : "Received"} requests marked Live`}
        className="max-w-xl"
        closeDisabled={busy}
      >
        <div className="space-y-4 text-sm">
          <div className="grid grid-cols-3 gap-2" aria-label="Check summary">
            {[
              {
                label: "Verified",
                count: verified.length,
                color: "text-[var(--green)]",
              },
              {
                label: "Missing",
                count: missing.length,
                color: "text-[var(--red)]",
              },
              {
                label: "Could not verify",
                count: unavailable.length,
                color: "text-[var(--muted)]",
              },
            ].map(({ label, count, color }) => (
              <div
                key={label}
                className="rounded-xl border border-[var(--border)] px-2 py-3 text-center"
              >
                <strong className={`block text-lg ${color}`}>{count}</strong>
                {label}
              </div>
            ))}
          </div>
          {busy && (
            <p role="status">
              Checking live links…{" "}
              {total === undefined
                ? ""
                : `${rows.length} of ${Math.max(total, rows.length)} reviewed`}
            </p>
          )}
          {complete && (
            <p role="status" className="font-medium">
              {rows.length === 0
                ? "There are no live links for this partner and direction."
                : missing.length || unavailable.length
                  ? `Verified ${verified.length} of ${rows.length} live links. See the exceptions below.`
                  : `All ${rows.length} live links verified.`}
            </p>
          )}
          {error && (
            <div role="alert" className="space-y-2">
              <p className="text-[var(--red)]">
                {error}{" "}
                {rows.length > 0 &&
                  `Results are partial (${rows.length} reviewed).`}
              </p>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => void scan(true)}
              >
                {cursor.current ? "Continue check" : "Try again"}
              </Button>
            </div>
          )}
          {[
            { label: "Missing", items: missing },
            { label: "Could not verify", items: unavailable },
          ].map(
            ({ label, items }) =>
              !busy &&
              items.length > 0 && (
                <section key={label} className="space-y-2">
                  <h3 className="font-semibold">{label}</h3>
                  <ul className="divide-y divide-[var(--border)]">
                    {items.map((row) => (
                      <li key={row.id} className="min-w-0 break-words py-2">
                        <Link
                          replace
                          href={`/requests?partner=${partner}&view=${direction}&request=${row.id}`}
                          className="font-medium underline"
                          onClick={() => {
                            if (!busy) setOpen(false);
                          }}
                        >
                          #{row.number} · {row.label}
                        </Link>
                        <p className="text-[var(--muted)]">{row.explanation}</p>
                      </li>
                    ))}
                  </ul>
                </section>
              ),
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
