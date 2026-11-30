"use client";

import { useEffect, useState } from "react";
import {
  requestPill,
  requestPillBar,
} from "@/components/requests/request-pill-bar";
import { cn } from "@/lib/utils";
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
      className={cn(requestPillBar, "mx-auto max-w-[38rem] grid-cols-2")}
      role="tablist"
      aria-label="Request direction"
    >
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
            className={requestPill(view === item)}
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
    <div className="space-y-4">
      {control}
      <div
        id="request-direction-panel"
        role="tabpanel"
        aria-labelledby={`requests-tab-${view}`}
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
        />
      </div>
    </div>
  );
}
