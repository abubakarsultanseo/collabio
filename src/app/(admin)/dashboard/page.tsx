import { StatusBadge } from "@/components/status-badge";
import Link from "next/link";
import { EmptyState } from "@/components/app/empty-state";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { ArrowUpRight, Inbox, Users } from "lucide-react";
import { requireUser } from "@/server/auth";
import { getProfile } from "@/server/profile";
import { requestLabel } from "@/lib/request-content";
import { missingColumn } from "@/lib/supabase/schema-error";
import { createAdminClient } from "@/lib/supabase/admin";

function formatDate(value: string) {
  return new Intl.DateTimeFormat("en-PK", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Karachi",
  }).format(new Date(value));
}

export default async function Dashboard() {
  const user = await requireUser();
  const profile = await getProfile(user.id);
  const adminView = profile?.role === "admin";
  const db = createAdminClient();
  const partnershipQuery = db
    .from("partnerships")
    .select("id,name,user_a_id,user_b_id,created_at")
    .order("created_at", { ascending: false });
  const { data: partnerships, error: partnershipError } = adminView
    ? await partnershipQuery
    : await partnershipQuery.or(
        `user_a_id.eq.${user.id},user_b_id.eq.${user.id}`,
      );
  if (partnershipError) throw new Error(partnershipError.message);
  const rows = partnerships ?? [];
  const ids = rows.map((row) => row.id);
  const permission = adminView
    ? null
    : await db
        .from("partner_permissions")
        .select("view_requests")
        .eq("partner_id", user.id)
        .maybeSingle();
  if (permission?.error) throw new Error(permission.error.message);
  const canViewRequests = permission?.data?.view_requests !== false;
  const requestFields =
    "id,partnership_id,sender_id,receiver_id,partner_id,status,anchor_text,placement_page_url,deadline_at,first_viewed_at,was_overdue,created_at,request_type";
  async function loadRequests() {
    if (!ids.length || !canViewRequests) return { data: [], error: null };
    const result = await db
      .from("requests")
      .select(
        `${requestFields},import_key,import_date_unknown,partner_request_number`,
      )
      .in("partnership_id", ids)
      .neq("status", "cancelled")
      .order("created_at", { ascending: false })
      .limit(8);
    if (
      !missingColumn(result.error, "import_key") &&
      !missingColumn(result.error, "import_date_unknown") &&
      !missingColumn(result.error, "partner_request_number")
    )
      return result;
    const legacyQuery = db.from("requests");
    const legacy = await (
      missingColumn(result.error, "import_key")
        ? legacyQuery.select(requestFields)
        : legacyQuery.select(`${requestFields},import_key`)
    )
      .in("partnership_id", ids)
      .neq("status", "cancelled")
      .order("created_at", { ascending: false })
      .limit(8);
    return {
      data:
        legacy.data?.map((row) => ({
          ...row,
          import_key: "import_key" in row ? row.import_key : null,
          import_date_unknown:
            "import_date_unknown" in row ? row.import_date_unknown : false,
          partner_request_number: null,
        })) ?? [],
      error: legacy.error,
    };
  }

  const [
    { data: requests, error: requestsError },
    { data: requestCounts, error: totalsError },
    { count: activePartnerCount, error: countError },
    { data: deletedPartners, error: deletedPartnersError },
  ] = await Promise.all([
    loadRequests(),
    ids.length && canViewRequests
      ? db.rpc("collabio_dashboard_request_totals", { p_viewer: user.id })
      : Promise.resolve({ data: [], error: null }),
    adminView
      ? db
          .from("profiles")
          .select("id", { count: "exact", head: true })
          .eq("role", "partner")
          .eq("account_status", "active")
      : Promise.resolve({ count: 1, error: null }),
    adminView && ids.length
      ? db.from("profiles").select("id").not("deleted_at", "is", null)
      : Promise.resolve({ data: [], error: null }),
  ]);
  if (requestsError) throw new Error(requestsError.message);
  if (totalsError) throw new Error(totalsError.message);
  if (countError) throw new Error(countError.message);
  if (
    deletedPartnersError &&
    !missingColumn(deletedPartnersError, "deleted_at")
  )
    throw new Error(deletedPartnersError.message);
  type DashboardCount = {
    partnership_id: string;
    total: number;
    live: number;
    sent: number;
    received: number;
    overdue: number;
    awaiting_review: number;
    received_today: number;
    sent_today: number;
  };
  const counts: DashboardCount[] = requestCounts ?? [];
  const countsByPartner = new Map(
    counts.map((row) => [row.partnership_id, row]),
  );
  const sum = (key: Exclude<keyof DashboardCount, "partnership_id">) =>
    counts.reduce((total, row) => total + Number(row[key] ?? 0), 0);
  const receivedToday = sum("received_today");
  const sentToday = sum("sent_today");
  const awaitingReview = sum("awaiting_review");
  const overdue = sum("overdue");
  const live = sum("live");
  const recent = (requests ?? []).filter((row) => row.status !== "cancelled");
  const deletedIds = new Set(deletedPartners?.map((partner) => partner.id));
  const partnerStats = rows
    .filter(
      ({ user_a_id, user_b_id }) =>
        !deletedIds.has(user_a_id) && !deletedIds.has(user_b_id),
    )
    .map((partnership) => {
      const counterpartId =
        partnership.user_a_id === user.id
          ? partnership.user_b_id
          : partnership.user_a_id;
      const stats = countsByPartner.get(partnership.id);
      return {
        id: partnership.id,
        name: partnership.name,
        counterpartId,
        count: stats?.total ?? 0,
        inbound: stats?.received ?? 0,
        outbound: stats?.sent ?? 0,
      };
    });
  const profileIds = [
    ...new Set(recent.flatMap((row) => [row.sender_id, row.receiver_id])),
  ];
  const { data: people } = profileIds.length
    ? await db
        .from("profiles")
        .select("id,full_name,email")
        .in("id", profileIds)
    : { data: [] };
  const personMap = Object.fromEntries(
    (people ?? []).map((person) => [person.id, person]),
  );
  const statCards = adminView
    ? [
        {
          label: "Active Partners",
          value: activePartnerCount ?? 0,
          color: "text-[var(--brand-dark)]",
        },
        {
          label: "Total Requests",
          value: sum("total"),
          color: "text-[var(--brand-dark)]",
        },
        {
          label: "Live Placements",
          value: live,
          color: "text-[var(--green)]",
        },
        {
          label: "Overdue Requests",
          value: overdue,
          color: "text-[var(--red)]",
        },
      ]
    : [
        {
          label: "Requests Received",
          value: sum("received"),
          color: "text-[var(--brand-dark)]",
        },
        {
          label: "Requests Sent",
          value: sum("sent"),
          color: "text-[var(--brand-dark)]",
        },
        {
          label: "Live Placements",
          value: live,
          color: "text-[var(--green)]",
        },
        {
          label: "Pending & Overdue",
          value: overdue,
          color: "text-[var(--red)]",
        },
      ];
  return (
    <div className="page-enter mx-auto max-w-[1440px] space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">
            {adminView
              ? "Admin Dashboard"
              : "Welcome back, " + (profile?.full_name ?? user.email)}
          </h1>
          <p className="mt-1 text-sm text-[var(--muted)]">
            {adminView
              ? "See what needs attention and manage partner requests."
              : "See incoming requests, track work, and contact your partners."}
          </p>
        </div>
        <Link href="/partnerships" className={buttonVariants()}>
          Send a request <ArrowUpRight size={16} aria-hidden />
        </Link>
      </header>

      <section
        aria-label="Workspace metrics"
        className="grid grid-cols-2 gap-3 xl:grid-cols-4"
      >
        {statCards.map(({ label, value, color }) => {
          const problem = color === "text-[var(--red)]" && value > 0;
          const contents = (
            <>
              <p className="text-sm text-[var(--muted)]">{label}</p>
              <p className="mt-1 text-2xl font-semibold tabular-nums">
                {value}
              </p>
            </>
          );
          return problem ? (
            <Link
              key={label}
              href="/pending-overdue"
              className="rounded-xl border border-[var(--red)] bg-[var(--danger-bg)] p-5 shadow-sm motion-safe:transition-transform motion-safe:hover:-translate-y-0.5"
            >
              {contents}
            </Link>
          ) : (
            <article key={label} className="os-card p-5">
              {contents}
            </article>
          );
        })}
      </section>

      <section className="grid min-w-0 gap-5 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <article className="os-card min-w-0 overflow-hidden">
          <header className="flex items-center justify-between gap-3 border-b border-[var(--border)] p-5">
            <h2 className="font-semibold">Recent requests</h2>
            <Link
              href="/requests"
              className={buttonVariants({ variant: "ghost", size: "sm" })}
            >
              All requests
            </Link>
          </header>
          {recent.length === 0 ? (
            <div className="p-4">
              <EmptyState
                icon={Inbox}
                title="No requests yet"
                hint="Open a partner workspace to send the first request."
              />
            </div>
          ) : (
            <ul className="divide-y">
              {recent.map((row) => {
                const sent = row.sender_id === user.id;
                const peer = personMap[sent ? row.receiver_id : row.sender_id];
                const anchor = requestLabel(row);
                return (
                  <li key={row.id}>
                    <Link
                      href={`/requests?view=${sent ? "sent" : "received"}&partner=${row.partnership_id}&request=${row.id}`}
                      className="flex min-h-11 items-start justify-between gap-3 px-4 py-3 hover:bg-[var(--canvas)]"
                    >
                      <span className="min-w-0">
                        <span
                          className="block truncate text-sm font-semibold"
                          title={anchor}
                        >
                          {row.partner_request_number
                            ? `#${row.partner_request_number} · `
                            : ""}
                          {anchor}
                        </span>
                        <span className="mt-0.5 block truncate text-xs text-[var(--muted)]">
                          {sent ? "To" : "From"} {peer?.full_name ?? "Partner"}{" "}
                          ·{" "}
                          {row.import_date_unknown
                            ? "Date unavailable"
                            : formatDate(row.created_at)}
                        </span>
                      </span>
                      <StatusBadge status={row.status} className="shrink-0" />
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </article>

        <article className="os-card p-5">
          <h2 className="font-semibold">Needs attention</h2>
          <ul className="mt-3 divide-y">
            {[
              {
                label: "Waiting to be seen",
                count: awaitingReview,
                href: "/requests/inbox",
                tone: "border-[var(--amber)] bg-[var(--warning-bg)] text-[var(--amber)]",
              },
              { label: "Received today", count: receivedToday },
              { label: "Sent today", count: sentToday },
              {
                label: "Overdue",
                count: overdue,
                href: "/pending-overdue",
                tone: "border-[var(--red)] bg-[var(--danger-bg)] text-[var(--red)]",
              },
            ].map(({ label, count, href, tone }) => {
              const content = (
                <>
                  <span className="text-sm">{label}</span>
                  <strong
                    className={cn(
                      "rounded-full px-2 text-sm tabular-nums",
                      count > 0 ? tone : "bg-[var(--canvas)]",
                    )}
                  >
                    {count}
                  </strong>
                </>
              );
              return (
                <li key={label}>
                  {href && count > 0 ? (
                    <Link
                      href={href}
                      className="flex min-h-11 items-center justify-between gap-2 rounded-lg px-1 font-medium hover:bg-[var(--canvas)]"
                    >
                      {content}
                    </Link>
                  ) : (
                    <div className="flex min-h-11 items-center justify-between gap-2 px-1">
                      {content}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
          <Link
            href="/pending-overdue"
            className="mt-4 inline-block text-sm font-semibold text-[var(--brand-dark)]"
          >
            Review pending &amp; overdue →
          </Link>
        </article>
      </section>

      <details className="os-card space-y-3 px-4 py-2">
        <summary className="cursor-pointer py-2 font-semibold">
          Partner workspaces
        </summary>
        <header className="flex justify-end">
          <Link
            href="/partnerships"
            className={buttonVariants({ variant: "outline", size: "sm" })}
          >
            All workspaces
          </Link>
        </header>
        {partnerStats.length === 0 ? (
          <EmptyState
            icon={Users}
            title="No active partner workspaces"
            hint="Accepting a partner invitation will create a workspace."
          />
        ) : (
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {partnerStats.map((partner) => (
              <Link
                key={partner.id}
                href={`/partnerships/${partner.id}`}
                className="os-card os-card-interactive min-w-0 p-4"
              >
                <div className="flex items-center justify-between gap-2">
                  <h3 className="truncate font-semibold" title={partner.name}>
                    {partner.name}
                  </h3>
                  <ArrowUpRight
                    size={15}
                    className="shrink-0 text-[var(--muted)]"
                    aria-hidden
                  />
                </div>
                <p className="mt-2 text-sm text-[var(--muted)]">
                  {partner.inbound} received · {partner.outbound} sent
                </p>
              </Link>
            ))}
          </div>
        )}
      </details>
    </div>
  );
}
