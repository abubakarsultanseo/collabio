import { after, NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import {
  liveLinkFinding,
  type LiveLinkReviewBatch,
} from "@/lib/live-link-review";
import {
  claimLinks,
  deliverLinkEmails,
  linkSettings,
  runLink,
} from "@/server/link-checker";
import {
  errorCode,
  jsonError,
  limited,
  workflowSession,
} from "@/server/workflow-access";

export const maxDuration = 60;

const batchSize = 4;
const uuid = z.string().uuid();
const scope = z.object({
  partner: uuid,
  direction: z.enum(["sent", "received"]),
  cursor: uuid.nullish(),
});

export async function POST(request: Request) {
  try {
    const session = await workflowSession();
    if (!session) return jsonError("Sign in to continue.", 401);
    const parsed = scope.safeParse(await request.json().catch(() => null));
    if (!parsed.success)
      return jsonError("Choose a partner and direction.", 400);
    const { partner, direction, cursor } = parsed.data;
    const { db, user } = session;

    if (
      !cursor &&
      (await limited(db, `live-link-review:start:${user.id}`, 60, 4))
    ) {
      return jsonError("Try another scan in a minute.", 429);
    }
    if (await limited(db, `live-link-review:batch:${user.id}`, 60, 40)) {
      return jsonError("Too many checks. Try again in a minute.", 429);
    }

    const client = await createClient();
    // Query through the signed-in client so a forged partnership or cursor cannot expand access.
    let rows = client
      .from("requests")
      .select(
        "id,updated_at,request_code:partner_request_number,anchor_text,placement_page_url,live_url,request_type",
        cursor ? undefined : { count: "exact" },
      )
      .eq("partnership_id", partner)
      .eq("status", "live")
      .eq(direction === "sent" ? "sender_id" : "receiver_id", user.id)
      .order("id")
      .limit(batchSize + 1);
    if (cursor) rows = rows.gt("id", cursor);

    const selected = await rows;
    if (selected.error) throw selected.error;
    const candidates = (selected.data ?? []).slice(0, batchSize);
    if (!candidates.length)
      return NextResponse.json({
        rows: [],
        next: null,
        total: selected.count ?? undefined,
      });

    const settings = await linkSettings(db);
    const results: LiveLinkReviewBatch["rows"] = [];
    const groups = new Map<string, typeof candidates>();
    for (const row of candidates) {
      const page =
        row.live_url ??
        (row.request_type === "guest_post" ? "" : row.placement_page_url);
      let host = "";
      try {
        host = new URL(page).hostname.toLowerCase().replace(/^www\./, "");
      } catch {
        /* The checker supplies the reason for an invalid or missing page. */
      }
      const group = groups.get(host) ?? [];
      group.push(row);
      groups.set(host, group);
    }
    await Promise.all(
      [...groups.values()].map(async (group) => {
        for (const row of group) {
          let check: Parameters<typeof liveLinkFinding>[0] = {
            result: "unverifiable",
          };
          let claimId: string | undefined;
          try {
            if (await limited(db, `link-check:request:${row.id}`, 60, 1)) {
              check = { result: "unverifiable", error: "rate_limited" };
            } else {
              const claimed = await claimLinks(db, 1, row.id);
              claimId = claimed.claimId;
              const entry = claimed.claims[0];
              if (!entry) {
                check = { result: "unverifiable", error: "already_checking" };
              } else if (
                entry.item.status !== "live" ||
                entry.item.updated_at !== row.updated_at
              ) {
                check = { result: "unverifiable", error: "request_changed" };
              } else {
                const outcome = await runLink(
                  db,
                  entry,
                  claimId,
                  settings,
                  "check",
                  user.id,
                );
                check = outcome.saved
                  ? outcome.check
                  : { result: "unverifiable", error: "request_changed" };
                if (outcome.saved) claimId = undefined;
              }
            }
          } catch (error) {
            console.error("Live link review failed", errorCode(error));
          } finally {
            if (claimId) {
              await db
                .from("request_link_health")
                .update({ claim_id: null, claim_until: null })
                .eq("claim_id", claimId);
            }
          }
          results.push({
            id: row.id,
            number: row.request_code,
            label: row.anchor_text || row.placement_page_url,
            ...liveLinkFinding(check),
          });
        }
      }),
    );
    if (settings.alerts) {
      after(() =>
        deliverLinkEmails(db).catch((error) =>
          console.error(
            "Live link review email delivery failed",
            errorCode(error),
          ),
        ),
      );
    }
    const data: LiveLinkReviewBatch = {
      rows: results.sort(
        (a, b) => a.number - b.number || a.id.localeCompare(b.id),
      ),
      next:
        (selected.data?.length ?? 0) > batchSize
          ? candidates[batchSize - 1].id
          : null,
      total: selected.count ?? undefined,
    };
    return NextResponse.json(data);
  } catch (error) {
    console.error("Live link review unavailable", errorCode(error));
    return jsonError("Could not check live links.", 500);
  }
}
