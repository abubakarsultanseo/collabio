import Link from "next/link";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { requireUser } from "@/server/auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { StatusBadge } from "@/components/status-badge";

function domainOf(value: string) {
  try {
    const url = new URL(
      /^https?:\/\//i.test(value) ? value : `https://${value}`,
    );
    const host = url.hostname.replace(/^www\./i, "").replace(/\.$/, "");
    return z
      .string()
      .max(253)
      .regex(/^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i)
      .parse(host);
  } catch {
    return "";
  }
}

export default async function DomainHistory({
  searchParams,
}: {
  searchParams: Promise<{ domain?: string; page?: string }>;
}) {
  await requireUser();
  const search = await searchParams;
  const domain = domainOf((search.domain ?? "").slice(0, 2048).trim());
  const page = /^\d{1,5}$/.test(search.page ?? "")
    ? Math.max(0, Number(search.page) - 1)
    : 0;
  const client = await createClient();
  const result = domain
    ? await client
        .from("requests")
        .select(
          "id,partnership_id,request_code:partner_request_number,placement_page_url,anchor_text,target_link,status,created_at,live_at,live_url,workspace:partnerships(name)",
          { count: "exact" },
        )
        .or(
          `placement_host.eq.${domain},target_host.eq.${domain},live_host.eq.${domain}`,
        )
        .order("created_at", { ascending: false })
        .order("id")
        .range(page * 50, page * 50 + 49)
    : null;
  const groups = new Map<
    string,
    NonNullable<NonNullable<typeof result>["data"]>
  >();
  for (const row of result?.data ?? []) {
    const rows = groups.get(row.partnership_id) ?? [];
    rows.push(row);
    groups.set(row.partnership_id, rows);
  }
  return (
    <section className="mx-auto max-w-6xl space-y-4">
      <h1 className="text-2xl font-semibold">Domain History</h1>
      <form className="flex flex-wrap gap-2">
        <Input
          name="domain"
          aria-label="Domain"
          placeholder="example.com"
          defaultValue={search.domain?.slice(0, 253)}
          required
          className="max-w-sm"
        />
        <Button>Search</Button>
      </form>
      {search.domain && !domain && <p role="alert">Enter a valid domain.</p>}
      {result?.error && <p role="alert">Could not load domain history.</p>}
      {result && !result.error && (
        <p className="text-sm text-[var(--muted)]">
          {result.count ?? 0} matching requests for {domain}
        </p>
      )}
      {[...groups.entries()].map(([id, rows]) => {
        const workspace = rows[0]?.workspace as unknown as {
          name?: string;
        } | null;
        return (
          <section
            key={id}
            className="os-card divide-y divide-[var(--border)] p-4"
          >
            <h2 className="pb-2 font-semibold">
              {workspace?.name ?? "Partner workspace"}
            </h2>
            {rows.map((row) => (
              <article
                key={row.id}
                className="space-y-1 break-words py-3 text-sm"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <Link
                    href={`/requests?partner=${id}&request=${row.id}`}
                    className="font-semibold underline"
                  >
                    #{row.request_code} · {row.anchor_text || "Request"}
                  </Link>
                  <StatusBadge status={row.status} />
                </div>
                <p>Placement: {row.placement_page_url}</p>
                {row.target_link && <p>Target: {row.target_link}</p>}
                {row.live_url && <p>Published: {row.live_url}</p>}
                <p className="text-[var(--muted)]">
                  Created{" "}
                  {new Date(row.created_at).toLocaleDateString("en-PK", {
                    timeZone: "Asia/Karachi",
                  })}
                  {row.live_at &&
                    ` · Live ${new Date(row.live_at).toLocaleDateString("en-PK", { timeZone: "Asia/Karachi" })}`}
                </p>
              </article>
            ))}
          </section>
        );
      })}
      <nav aria-label="Domain history pages" className="flex gap-3 text-sm">
        {page > 0 && (
          <Link className="underline" href={`?domain=${domain}&page=${page}`}>
            Previous
          </Link>
        )}
        {(result?.count ?? 0) > (page + 1) * 50 && (
          <Link
            className="underline"
            href={`?domain=${domain}&page=${page + 2}`}
          >
            Next
          </Link>
        )}
      </nav>
    </section>
  );
}
