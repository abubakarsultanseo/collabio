"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/app/toast";

export function QueueLinkCheck({
  partner,
  liveOnly = false,
}: {
  partner?: string;
  liveOnly?: boolean;
}) {
  const [batch, setBatch] = useState<{
    id: string;
    queued: number;
    checked: number;
  }>();
  const [busy, setBusy] = useState(false);
  const notify = useToast();
  async function update(refresh = false) {
    setBusy(true);
    try {
      const response = await fetch(
        refresh ? `/api/link-checks?batch=${batch?.id}` : "/api/link-checks",
        refresh
          ? { cache: "no-store" }
          : {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ action: "queue", partner, liveOnly }),
            },
      );
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      setBatch({
        id: data.id ?? batch?.id,
        queued: data.queued,
        checked: data.checked ?? 0,
      });
      if (!refresh) notify(`${data.queued} links queued for the scheduler.`);
    } catch (error) {
      notify(
        error instanceof Error
          ? error.message
          : "Could not update check batch.",
        "error",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button
        variant="outline"
        type="button"
        disabled={busy}
        onClick={() => void update()}
      >
        {busy
          ? "Working…"
          : liveOnly
            ? "Check all live links"
            : "Queue all eligible links"}
      </Button>
      {batch && (
        <>
          <span role="status" className="text-xs">
            {batch.checked} of {batch.queued} checked
          </span>
          {batch.checked < batch.queued && (
            <Button
              variant="ghost"
              type="button"
              size="sm"
              disabled={busy}
              onClick={() => void update(true)}
            >
              Refresh progress
            </Button>
          )}
        </>
      )}
    </div>
  );
}
