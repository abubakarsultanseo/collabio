"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import Link from "next/link";
import { Button, buttonVariants } from "@/components/ui/button";
import { RequestPartnerPicker } from "@/components/requests/request-partner-picker";
import { useSearchParams } from "next/navigation";
import {
  requestPill,
  RequestPillBar,
} from "@/components/requests/request-pill-bar";
import RequestListWorkspace from "@/components/request-list-workspace";
import { requestViews, type RequestView } from "@/lib/request-statuses";
import type {
  InitialRequestList,
  Workspace,
} from "@/components/requests/request-list-cache";

type Direction = "sent" | "inbox";

export default function UnifiedRequestsWorkspace({
  received,
  sent,
  statusGroup,
  choices,
}: {
  received: InitialRequestList;
  sent: InitialRequestList;
  statusGroup?: RequestView;
  choices: Workspace[];
}) {
  const params = useSearchParams();
  const view = params.get("view") === "received" ? "inbox" : "sent";
  const current =
    choices.find((item) => item.id === params.get("partner")) ??
    choices.find((item) => item.id === sent.partnershipId) ??
    choices[0];
  const partnerId = current?.id;
  const [drawer, setDrawer] = useState(false);

  function selectPartner(id: string) {
    if (partnerId === id) return;
    const url = new URL(window.location.href);
    url.searchParams.set("partner", id);
    url.searchParams.delete("request");
    window.history.pushState(null, "", url);
    try {
      localStorage.setItem("collabio:last-partnership", id);
    } catch {
      /* optional */
    }
    void fetch("/api/preferences/last-partnership", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ partnershipId: id }),
    });
  }
  function choose(next: Direction, keyboard = false) {
    if (view === next) return;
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
    <RequestPillBar
      role="tablist"
      label="Request direction"
      count={2}
      selectedIndex={view === "sent" ? 0 : 1}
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
    </RequestPillBar>
  );
  return (
    <div className="space-y-4">
      <header className="flex min-w-0 items-center justify-between gap-3">
        <RequestPartnerPicker
          partners={choices}
          selected={current}
          onSelect={selectPartner}
        />
        {current ? (
          <Button
            type="button"
            onClick={() => setDrawer(true)}
            className="hidden shrink-0 md:inline-flex"
          >
            <Plus size={17} aria-hidden /> New Request
          </Button>
        ) : (
          <Link
            href="/partnerships"
            className={buttonVariants({ variant: "outline" })}
          >
            Partners
          </Link>
        )}
      </header>
      <div className="sticky top-[var(--header-height)] z-10 bg-[var(--canvas)] py-1 md:static md:max-w-[22.5rem]">
        {control}
      </div>
      {!!current && (
        <Button
          type="button"
          size="icon"
          onClick={() => setDrawer(true)}
          aria-label="New Request"
          title="New Request"
          className="request-create-fab fixed bottom-[calc(var(--mobile-nav-height)+1rem)] right-4 z-30 size-14 rounded-full shadow-md md:hidden"
        >
          <Plus size={24} aria-hidden />
        </Button>
      )}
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
          initialRequestId={params.get("request") ?? undefined}
          initialStatusGroup={
            requestViews.find(
              (item) => item.value === params.get("statusGroup"),
            )?.value ?? statusGroup
          }
          initialChoices={choices}
          activePartnerId={partnerId}
          drawer={drawer}
          setDrawer={setDrawer}
          unified
        />
      </div>
    </div>
  );
}
