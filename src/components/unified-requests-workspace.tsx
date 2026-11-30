"use client";

import { useEffect, useState } from "react";
import RequestListWorkspace from "@/components/request-list-workspace";
import type { RequestView } from "@/lib/request-statuses";
import type {
  InitialRequestList,
  Workspace,
} from "@/components/requests/request-list-cache";

type Direction = "sent" | "inbox";

export default function UnifiedRequestsWorkspace({
  received,
  sent,
  initialView,
  requestId,
  statusGroup,
  choices,
}: {
  received: InitialRequestList;
  sent: InitialRequestList;
  initialView: Direction;
  requestId?: string;
  statusGroup?: RequestView;
  choices: Workspace[];
}) {
  const [view, setView] = useState(initialView);
  useEffect(() => {
    function followUrl() {
      setView(
        new URLSearchParams(location.search).get("view") === "sent"
          ? "sent"
          : "inbox",
      );
    }
    window.addEventListener("popstate", followUrl);
    return () => window.removeEventListener("popstate", followUrl);
  }, []);
  const [partnerId, setPartnerId] = useState(sent.partnershipId);
  const current = choices.find((item) => item.id === partnerId);
  function choose(next: Direction, keyboard = false) {
    if (view === next) return;
    setView(next);
    const params = new URLSearchParams(location.search);
    params.set("view", next === "sent" ? "sent" : "received");
    params.delete("request");
    window.history.pushState(null, "", `/requests?${params}`);
    if (keyboard)
      requestAnimationFrame(() =>
        document.getElementById(`requests-tab-${next}`)?.focus(),
      );
  }
  const control = (
    <div
      className="relative isolate inline-flex w-full max-w-[380px] rounded-xl border border-[var(--border)] bg-[var(--canvas)] p-1"
      role="tablist"
      aria-label="Request direction"
    >
      <span
        aria-hidden
        className={`absolute inset-y-1 left-1 -z-10 w-[calc(50%-0.25rem)] rounded-lg bg-[var(--text)] transition-transform duration-200 motion-reduce:transition-none ${view === "inbox" ? "translate-x-full" : ""}`}
      />
      {(["sent", "inbox"] as const).map((item) => {
        const count = item === "sent" ? current?.sent : current?.received;
        return (
          <button
            key={item}
            id={`requests-tab-${item}`}
            type="button"
            role="tab"
            aria-selected={view === item}
            aria-controls="request-direction-panel"
            tabIndex={view === item ? 0 : -1}
            onClick={() => choose(item)}
            onKeyDown={(event) => {
              if (event.key !== "ArrowLeft" && event.key !== "ArrowRight")
                return;
              event.preventDefault();
              choose(item === "sent" ? "inbox" : "sent", true);
            }}
            className={`min-h-11 flex-1 rounded-lg px-4 text-sm font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--brand)] ${view === item ? "text-[var(--card)]" : "text-[var(--muted)]"}`}
          >
            {item === "inbox" && !!current?.unread && (
              <span
                className="mr-1 inline-block size-2 rounded-full bg-[var(--brand)]"
                aria-label="New requests"
              />
            )}
            {item === "sent" ? "Sent" : "Received"} {count ? `(${count})` : ""}
          </button>
        );
      })}
    </div>
  );
  return (
    <div
      id="request-direction-panel"
      role="tabpanel"
      aria-label={view === "sent" ? "Sent requests" : "Received requests"}
    >
      <RequestListWorkspace
        key={view}
        scope={view}
        title="Requests"
        initial={view === "sent" ? sent : received}
        initialRequestId={view === initialView ? requestId : undefined}
        initialStatusGroup={statusGroup}
        initialChoices={choices}
        onPartnerChange={setPartnerId}
        activePartnerId={partnerId}
        unified
        directionControl={control}
      />
    </div>
  );
}
