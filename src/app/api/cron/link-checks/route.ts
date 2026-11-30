import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  claimLinks,
  deliverLinkEmails,
  linkSettings,
  runLink,
} from "@/server/link-checker";
import { cronAccess, errorCode, jsonError } from "@/server/workflow-access";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function GET(request: Request) {
  const denied = cronAccess(request);
  if (denied) return denied;
  const db = createAdminClient();
  const { data: run, error } = await db
    .from("link_checker_runs")
    .insert({})
    .select("id")
    .single();
  if (error) return jsonError("Could not start the checker.", 500);
  let checked = 0;
  let failed = 0;
  const started = Date.now();
  try {
    const settings = await linkSettings(db);
    const { claims, claimId } = await claimLinks(db, 25);
    // A hostname is assigned to one worker for this invocation.
    const domains = new Map<string, typeof claims>();
    for (const row of claims) {
      let host = "";
      try {
        host = new URL(
          row.item.live_url ?? row.item.placement_page_url,
        ).hostname.replace(/^www\./, "");
      } catch {
        /* Invalid URL. */
      }
      const stack = domains.get(host) ?? [];
      stack.push(row);
      domains.set(host, stack);
    }
    const queue = [...domains.values()];
    await Promise.all(
      Array.from({ length: Math.min(5, queue.length) }, async () => {
        for (let group = queue.shift(); group; group = queue.shift()) {
          for (const row of group) {
            if (Date.now() - started > 36000) return;
            try {
              const result = await runLink(db, row, claimId, settings);
              if (result.saved) checked++;
            } catch (error) {
              failed++;
              console.error("Link check failed", errorCode(error));
            }
          }
        }
      }),
    );
    await db
      .from("request_link_health")
      .update({ claim_id: null, claim_until: null })
      .eq("claim_id", claimId);
    if (settings.alerts && Date.now() - started < 45000)
      await deliverLinkEmails(db);
    return NextResponse.json({ checked, failed });
  } catch (error) {
    failed++;
    console.error("Link checker job failed", errorCode(error));
    return jsonError("The checker did not finish.", 500);
  } finally {
    await db
      .from("link_checker_runs")
      .update({
        finished_at: new Date().toISOString(),
        checked_count: checked,
        error_count: failed,
      })
      .eq("id", run.id);
  }
}
