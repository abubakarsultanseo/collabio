import Link from "next/link";
import { requireUser } from "@/server/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { getProfile } from "@/server/profile";
import { requestChoices } from "@/server/request-page";
import { linkSettings } from "@/server/link-checker";
import { LinkHealthBadge } from "@/components/requests/link-health-controls";
import { LinkTestForm } from "@/components/requests/link-test-form";
import { QueueLinkCheck } from "@/components/requests/queue-link-check";
import {
  requestPill,
  requestPillBar,
} from "@/components/requests/request-pill-bar";
import { Avatar } from "@/components/app/avatar";
import { Select } from "@/components/ui/select";
import { Button, buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { LinkHealth } from "@/lib/link-health";

const scopes = [
  ["all", "All Live Links"],
  ["received", "Links I Received"],
  ["gave", "Links I Gave"],
  ["partner", "Select Partner"],
] as const;

const categories = [
  ["verified", "Verified"],
  ["removed", "Removed"],
  ["warnings", "Warnings"],
  ["unverifiable", "Could not check"],
] as const;

type CheckerQuery = {
  scope?: string;
  partner?: string;
  filter?: string;
  page?: string;
};

export default async function LinkCheckerPage({
  searchParams,
}: {
  searchParams: Promise<CheckerQuery>;
}) {
  const user = await requireUser();
  const [query, profile, client] = await Promise.all([
    searchParams,
    getProfile(user.id),
    createClient(),
  ]);
  const admin = profile?.role === "admin";
  const tabs = admin ? scopes : scopes.slice(0, 3);
  const view = tabs.find(([key]) => key === query.scope)?.[0] ?? "all";
  const choices = view === "partner" ? (await requestChoices()).options : [];
  const selectedPartner = choices.find((choice) => choice.id === query.partner);
  const partner = selectedPartner?.id;
  const filter = categories.some(([key]) => key === query.filter)
    ? query.filter
    : "";
  const pending = admin && view !== "partner" && query.filter === "pending";
  const needsPartner = view === "partner" && !partner;
  const page = /^\d{1,4}$/.test(query.page ?? "")
    ? Math.max(0, Number(query.page) - 1)
    : 0;

  function pageLink(changes: CheckerQuery = {}) {
    const values = {
      scope: view,
      partner,
      filter: pending ? "pending" : filter,
      ...changes,
    };
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(values))
      if (value) params.set(key, value);
    const suffix = params.toString();
    return suffix ? `/link-checker?${suffix}` : "/link-checker";
  }

  function conditions(health?: string) {
    let list = client
      .from("request_link_health")
      .select(
        "request_id,link_status,removed_at,ignore_link_check,last_checked_at,noindex,canonical_url,auto_detected_live,request:requests!inner(id,partnership_id,request_code:partner_request_number,anchor_text,placement_page_url,request_type,live_url,sender_id)",
        { count: "exact" },
      );
    if (pending) {
      return list
        .in("request.status", [
          "accepted",
          "in_progress",
          "shared",
          "waiting_for_partner",
        ])
        .eq("ignore_link_check", false);
    }
    list = list.eq("request.status", "live");
    // The sender receives the placement. The receiver publishes it for the sender.
    if (view === "received") list = list.eq("request.sender_id", user.id);
    if (view === "gave") list = list.eq("request.receiver_id", user.id);
    if (view === "partner" && partner)
      list = list.eq("request.partnership_id", partner);
    if (health === "removed") list = list.not("removed_at", "is", null);
    if (health === "verified")
      list = list.eq("link_status", "verified").is("removed_at", null);
    if (health === "warnings")
      list = list.or(
        "link_status.in.(verified_anchor_changed,verified_nofollow,redirected),noindex.eq.true,canonical_url.not.is.null",
      );
    if (health === "unverifiable")
      list = list.eq("link_status", "unverifiable");
    return list;
  }

  const adminTools = async () => {
    if (!admin) return null;
    const db = createAdminClient();
    const [settings, run] = await Promise.all([
      linkSettings(db),
      db
        .from("link_checker_runs")
        .select("*")
        .order("started_at", { ascending: false })
        .limit(1)
        .maybeSingle(),
    ]);
    return { settings, run: run.data };
  };

  const [results, counts, tools] = await Promise.all([
    needsPartner
      ? null
      : conditions(filter)
          .order("removed_at", { ascending: false, nullsFirst: false })
          .order("last_checked_at", { ascending: false, nullsFirst: false })
          .order("request_id")
          .range(page * 25, page * 25 + 24),
    needsPartner || pending
      ? []
      : Promise.all(categories.map(([key]) => conditions(key).limit(0))),
    adminTools(),
  ]);

  const latest = tools?.run;
  const stale =
    !latest?.finished_at ||
    Date.now() - Date.parse(latest.finished_at) > 10_800_000;

  return (
    <main className="mx-auto max-w-6xl space-y-5">
      <header>
        <h1 className="text-2xl font-bold">Live Link Checker</h1>
      </header>
      <nav
        aria-label="Live link views"
        className={cn(
          requestPillBar,
          "mx-auto max-w-4xl",
          admin ? "grid-cols-4" : "grid-cols-3",
        )}
      >
        {tabs.map(([key, label]) => (
          <Link
            key={key}
            href={pageLink({
              scope: key,
              partner: key === "partner" ? partner : undefined,
              filter: undefined,
            })}
            aria-current={!pending && view === key ? "page" : undefined}
            className={requestPill(!pending && view === key)}
          >
            {label}
          </Link>
        ))}
      </nav>

      {view === "partner" && (
        <div className="flex flex-wrap items-end justify-center gap-3">
          {choices.length === 0 ? (
            <p>No partner workspaces available.</p>
          ) : (
            <form
              key={partner ?? "choose"}
              action="/link-checker"
              className="flex flex-wrap items-end gap-2"
            >
              <input type="hidden" name="scope" value="partner" />
              <label className="text-sm font-medium">
                Partner
                <Select
                  name="partner"
                  defaultValue={partner ?? ""}
                  required
                  className="mt-1 min-w-40"
                >
                  <option value="" disabled>
                    Choose a partner
                  </option>
                  {choices.map((choice) => (
                    <option key={choice.id} value={choice.id}>
                      {choice.counterpart_name ?? choice.name}
                    </option>
                  ))}
                </Select>
              </label>
              <Button type="submit" variant="outline">
                Show links
              </Button>
            </form>
          )}
          {selectedPartner && (
            <div className="mb-1 flex items-center gap-2">
              <Avatar
                name={selectedPartner.counterpart_name ?? selectedPartner.name}
                url={selectedPartner.avatar_url}
                className="size-8"
              />
              <span className="text-sm font-semibold">
                {selectedPartner.counterpart_name ?? selectedPartner.name}
              </span>
            </div>
          )}
        </div>
      )}

      {!needsPartner && !pending && (
        <nav aria-label="Link health filters" className="flex flex-wrap gap-2">
          <Link
            href={pageLink({ filter: undefined })}
            aria-current={!filter ? "page" : undefined}
            className={buttonVariants({
              variant: !filter ? "secondary" : "ghost",
              size: "sm",
            })}
          >
            All checks
          </Link>
          {categories.map(([key, label], index) => (
            <Link
              key={key}
              href={pageLink({ filter: key })}
              aria-current={filter === key ? "page" : undefined}
              className={buttonVariants({
                variant: filter === key ? "secondary" : "ghost",
                size: "sm",
              })}
            >
              {label} · {counts[index]?.count ?? "—"}
            </Link>
          ))}
        </nav>
      )}

      <div className={cn("grid gap-4", admin && "lg:grid-cols-[2fr_1fr]")}>
        <section
          className="os-card divide-y divide-[var(--border)] p-4"
          aria-label={pending ? "Pending checks" : "Live links"}
        >
          {pending && (
            <h2 className="pb-3 font-semibold">Pending auto-detect</h2>
          )}
          {results?.error ? (
            <p role="alert">Could not load link checks.</p>
          ) : needsPartner ? (
            <p>Choose a partner to see their live links.</p>
          ) : !results?.data?.length ? (
            <p>
              {pending
                ? "No pending links match."
                : "No live links match this view."}
            </p>
          ) : (
            results.data.map((row) => {
              const request = row.request as unknown as {
                id: string;
                partnership_id: string;
                request_code: number;
                anchor_text: string | null;
                placement_page_url: string;
                request_type: string;
                live_url: string | null;
                sender_id: string;
              };
              const direction =
                request.sender_id === user.id ? "sent" : "received";
              return (
                <article
                  key={row.request_id}
                  className="space-y-2 break-words py-3"
                >
                  <Link
                    href={`/requests?view=${direction}&partner=${request.partnership_id}&request=${request.id}`}
                    className="font-semibold underline"
                  >
                    #{request.request_code} · {request.anchor_text || "Request"}
                  </Link>
                  <p className="break-all text-xs text-[var(--muted)]">
                    {request.live_url ?? request.placement_page_url}
                  </p>
                  <LinkHealthBadge
                    health={row as unknown as LinkHealth}
                    waiting={
                      request.request_type === "guest_post" && !request.live_url
                    }
                  />
                </article>
              );
            })
          )}
          {results && (page > 0 || (results.count ?? 0) > (page + 1) * 25) && (
            <nav aria-label="Result pages" className="flex gap-4 pt-3 text-sm">
              {page > 0 && (
                <Link href={pageLink({ page: String(page) })}>Previous</Link>
              )}
              {(results.count ?? 0) > (page + 1) * 25 && (
                <Link href={pageLink({ page: String(page + 2) })}>Next</Link>
              )}
            </nav>
          )}
        </section>

        {tools && (
          <aside className="space-y-4" aria-label="Admin link checker tools">
            <section className="os-card space-y-3 p-4 text-sm">
              <h2 className="font-semibold">Automatic checks</h2>
              <p>
                {tools.settings.alerts
                  ? "Alerts enabled"
                  : "Shadow mode · results only"}{" "}
                ·{" "}
                <Link href="/settings#link-checker" className="underline">
                  Settings
                </Link>
              </p>
              <p
                className={stale ? "text-[var(--red)]" : "text-[var(--muted)]"}
              >
                {latest?.finished_at
                  ? `Last completed run: ${new Date(latest.finished_at).toLocaleString("en-PK", { timeZone: "Asia/Karachi" })} · ${latest.checked_count} checked · ${latest.error_count} errors`
                  : "No completed run recorded."}
                {stale && " No completed run in the last 3 hours."}
              </p>
              <Link
                href={pageLink({
                  scope: "all",
                  partner: undefined,
                  filter: pending ? undefined : "pending",
                })}
                className="inline-block underline"
              >
                {pending
                  ? "Return to live links"
                  : "Review pending auto-detect"}
              </Link>
              <QueueLinkCheck />
            </section>
            <LinkTestForm />
          </aside>
        )}
      </div>
    </main>
  );
}
