import { QueueLinkCheck } from "@/components/requests/queue-link-check";
import Link from "next/link";
import { requireAdmin } from "@/server/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { linkSettings } from "@/server/link-checker";
import { LinkHealthBadge } from "@/components/requests/link-health-controls";
import { LinkTestForm } from "@/components/requests/link-test-form";
import type { LinkHealth } from "@/lib/link-health";

export default async function LinkCheckerPage({
  searchParams,
}: {
  searchParams: Promise<{ filter?: string; page?: string }>;
}) {
  await requireAdmin();
  const query = await searchParams;
  const db = createAdminClient();
  const filter = [
    "verified",
    "removed",
    "warnings",
    "unverifiable",
    "pending",
  ].includes(query.filter ?? "")
    ? query.filter
    : "";
  const page = /^\d{1,4}$/.test(query.page ?? "")
    ? Math.max(0, Number(query.page) - 1)
    : 0;
  const conditions = (value: string | undefined) => {
    let list = db
      .from("request_link_health")
      .select(
        "*,request:requests!inner(id,status,partnership_id,request_code:partner_request_number,anchor_text,placement_page_url)",
        { count: "exact" },
      );
    if (value === "removed") list = list.not("removed_at", "is", null);
    if (value === "verified")
      list = list.eq("link_status", "verified").is("removed_at", null);
    if (value === "warnings")
      list = list.or(
        "link_status.in.(verified_anchor_changed,verified_nofollow,redirected),noindex.eq.true,canonical_url.not.is.null",
      );
    if (value === "unverifiable") list = list.eq("link_status", "unverifiable");
    if (value === "pending")
      list = list
        .in("request.status", [
          "accepted",
          "in_progress",
          "shared",
          "waiting_for_partner",
        ])
        .eq("ignore_link_check", false);
    return list;
  };
  const categories = [
    ["verified", "Verified"],
    ["removed", "Removed"],
    ["warnings", "Warnings"],
    ["unverifiable", "Could not check"],
    ["pending", "Pending auto-detect"],
  ];
  const [settings, run, results, counts] = await Promise.all([
    linkSettings(db),
    db
      .from("link_checker_runs")
      .select("*")
      .order("started_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
    conditions(filter)
      .order("removed_at", { ascending: false, nullsFirst: false })
      .order("last_checked_at", { ascending: false, nullsFirst: false })
      .range(page * 25, page * 25 + 24),
    Promise.all(categories.map(([key]) => conditions(key).limit(0))),
  ]);
  const latest = run.data;
  const stale =
    !latest?.finished_at ||
    Date.now() - Date.parse(latest.finished_at) > 10800000;
  return (
    <main className="mx-auto max-w-6xl space-y-5">
      <header>
        <h1 className="text-2xl font-bold">Link Checker</h1>
        <p className="mt-1 text-sm">
          {settings.alerts ? "Alerts enabled" : "Shadow mode · results only"} ·{" "}
          <Link href="/settings#link-checker" className="underline">
            Settings
          </Link>
        </p>
      </header>
      <p className={stale ? "text-[var(--red)]" : "text-[var(--muted)]"}>
        {latest?.finished_at
          ? `Last completed run: ${new Date(latest.finished_at).toLocaleString("en-PK", { timeZone: "Asia/Karachi" })} · ${latest.checked_count} checked · ${latest.error_count} errors`
          : "No completed run recorded."}
        {stale && " No completed run in the last 3 hours."}
      </p>
      <QueueLinkCheck />
      <nav
        aria-label="Link health filters"
        className="flex flex-wrap gap-2 text-sm"
      >
        <Link href="/link-checker" className="os-card p-2">
          All
        </Link>
        {categories.map(([key, label], index) => (
          <Link
            key={key}
            href={`/link-checker?filter=${key}`}
            aria-current={filter === key ? "page" : undefined}
            className="os-card p-2"
          >
            {label} · {counts[index].count ?? "—"}
          </Link>
        ))}
      </nav>
      <div className="grid gap-4 lg:grid-cols-[2fr_1fr]">
        <section className="os-card divide-y divide-[var(--border)] p-4">
          {results.error ? (
            <p role="alert">Could not load link checks.</p>
          ) : !results.data?.length ? (
            <p>No links match.</p>
          ) : (
            results.data.map((row) => {
              const request = row.request as unknown as {
                id: string;
                partnership_id: string;
                request_code: number;
                anchor_text: string;
              };
              return (
                <article key={row.request_id} className="space-y-2 py-3">
                  <Link
                    href={`/requests?partner=${request.partnership_id}&request=${request.id}`}
                    className="font-semibold underline"
                  >
                    #{request.request_code} · {request.anchor_text || "Request"}
                  </Link>
                  <LinkHealthBadge health={row as unknown as LinkHealth} />
                </article>
              );
            })
          )}
          <nav aria-label="Result pages" className="flex gap-4 pt-2 text-sm">
            {page > 0 && (
              <Link href={`/link-checker?filter=${filter ?? ""}&page=${page}`}>
                Previous
              </Link>
            )}
            {(results.count ?? 0) > (page + 1) * 25 && (
              <Link
                href={`/link-checker?filter=${filter ?? ""}&page=${page + 2}`}
              >
                Next
              </Link>
            )}
          </nav>
        </section>
        <LinkTestForm />
      </div>
    </main>
  );
}
