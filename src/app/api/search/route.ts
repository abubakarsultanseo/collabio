import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import {
  normalizeSearch,
  searchLimit,
  type SearchItem,
  type WorkspaceSearch,
} from "@/lib/workspace-search";
import { requestLabel } from "@/lib/request-content";
import { getWorkspaceAccess } from "@/server/auth";
import { requestChoices } from "@/server/request-page";
import { requestList } from "@/server/request-list";

export async function GET(request: Request) {
  const access = await getWorkspaceAccess();
  if (access.state !== "active") {
    return NextResponse.json(
      { error: "An active workspace account is required." },
      {
        status:
          access.state === "signed_out"
            ? 401
            : access.state === "account_inactive"
              ? 403
              : 503,
      },
    );
  }
  const raw = new URL(request.url).searchParams.get("q") ?? "";
  const partnerTerm = normalizeSearch(raw);
  const query = raw.trim().slice(0, 80);
  const payload: WorkspaceSearch = { requests: [], partners: [] };
  if (!query || !partnerTerm) return NextResponse.json(payload);

  const current = { user: access.user, role: access.profile.role };
  const [requestResults, savedPartners, workspaces] = await Promise.allSettled([
    requestList(
      new URLSearchParams({ q: query, paged: "1", fields: "summary" }),
      current,
      { searchLimit },
    ),
    (async () => {
      const client = await createClient();
      return client
        .from("seo_partners")
        .select("id,name,website_url")
        .or(
          ["name", "website_url", "email", "contact_person", "niche", "country"]
            .map((field) => `${field}.ilike.%${partnerTerm}%`)
            .join(","),
        )
        .order("name")
        .limit(searchLimit);
    })(),
    requestChoices(),
  ]);

  if (requestResults.status === "fulfilled") {
    const response = requestResults.value;
    if (response.ok) {
      const { requests } = (await response.json()) as {
        requests: Array<
          Parameters<typeof requestLabel>[0] & {
            id: string;
            request_code: number;
            partnership_id: string;
            placement_page_url: string;
            isReceiver: boolean;
            status: string;
          }
        >;
      };
      payload.requests = requests.slice(0, searchLimit).map((item) => ({
        id: item.id,
        label: `#${item.request_code} · ${requestLabel(item)}`,
        detail: item.placement_page_url,
        href: `/requests?${new URLSearchParams({ view: item.isReceiver ? "received" : "sent", partner: item.partnership_id, request: item.id, ...(item.status === "cancelled" ? { statusGroup: "cancelled" } : {}) })}`,
      }));
    } else if (response.status !== 403) payload.unavailable = true;
  } else payload.unavailable = true;

  const partnerMatches: SearchItem[] = [];
  if (workspaces.status === "fulfilled") {
    const term = query.toLocaleLowerCase();
    for (const item of workspaces.value.options) {
      const name = item.counterpart_name ?? item.name;
      if (
        name.toLocaleLowerCase().includes(term) ||
        item.name.toLocaleLowerCase().includes(term)
      ) {
        partnerMatches.push({
          id: item.id,
          label: name,
          detail: "Shared workspace",
          href: `/partnerships/${item.id}`,
        });
      }
      if (partnerMatches.length === searchLimit) break;
    }
  } else payload.unavailable = true;
  if (savedPartners.status === "fulfilled" && !savedPartners.value.error) {
    for (const item of savedPartners.value.data ?? []) {
      partnerMatches.push({
        id: `site-${item.id}`,
        label: item.name,
        detail: item.website_url,
        href: `/partners?${new URLSearchParams({ site: item.id })}#site-${item.id}`,
      });
    }
  } else payload.unavailable = true;
  payload.partners = partnerMatches.slice(0, searchLimit);
  return NextResponse.json(payload, {
    headers: { "Cache-Control": "private, no-store" },
  });
}
