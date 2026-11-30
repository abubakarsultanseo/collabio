import { reportWorkflowError } from "@/server/workflow-errors";
import { after, NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { httpUrl } from "@/lib/request-input";
import { checkLink } from "@/server/link-inspection";
import {
  claimLinks,
  deliverLinkEmails,
  domainGate,
  linkSettings,
  runLink,
} from "@/server/link-checker";
import {
  errorCode,
  jsonError,
  limited,
  workflowSession,
} from "@/server/workflow-access";

export const maxDuration = 30;
const uuid = z.string().uuid();
const input = z.discriminatedUnion("action", [
  z.object({
    action: z.enum([
      "check",
      "verify",
      "pause",
      "resume",
      "confirm_removed",
      "undo",
    ]),
    id: uuid,
  }),
  z.object({
    action: z.literal("test"),
    page: httpUrl,
    anchor: z.string().trim().min(1).max(500),
    target: httpUrl,
  }),
  z.object({
    action: z.literal("queue"),
    partner: uuid.optional(),
    liveOnly: z.boolean().optional(),
  }),
]);

export async function GET(request: Request) {
  try {
    const session = await workflowSession();
    if (!session) return jsonError("Sign in to continue.", 401);
    const params = new URL(request.url).searchParams;
    if (params.has("batch")) {
      const batch = uuid.safeParse(params.get("batch"));
      if (!batch.success) return jsonError("Choose a check batch.", 400);
      const { data, error } = await session.db
        .rpc("collabio_link_batch_progress", {
          p_batch: batch.data,
          p_viewer: session.user.id,
        })
        .maybeSingle();
      if (error) throw error;
      if (!data) return jsonError("Check batch unavailable.", 404);
      return NextResponse.json(data);
    }
    const id = uuid.safeParse(params.get("id"));
    if (!id.success) return jsonError("Choose a request.", 400);
    const client = await createClient();
    const [{ data: health, error }, history] = await Promise.all([
      client
        .from("request_link_health")
        .select("*")
        .eq("request_id", id.data)
        .maybeSingle(),
      client
        .from("link_checks")
        .select("id,checked_at,http_status,result,error_code,final_url")
        .eq("request_id", id.data)
        .order("checked_at", { ascending: false })
        .limit(50),
    ]);
    if (error || history.error) throw error ?? history.error;
    if (!health) return jsonError("Request unavailable.", 404);
    return NextResponse.json({
      health,
      history: history.data,
      admin: session.profile.role === "admin",
    });
  } catch (error) {
    console.error("Link history unavailable", errorCode(error));
    return jsonError("Could not load link history.", 500);
  }
}

export async function POST(request: Request) {
  try {
    const session = await workflowSession();
    if (!session) return jsonError("Sign in to continue.", 401);
    const parsed = input.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return jsonError("Invalid link check.", 400);
    const data = parsed.data;
    const admin = session.profile.role === "admin";
    const db = session.db;
    const client = await createClient();
    if (await limited(db, `link-check:user:${session.user.id}`, 60, 16))
      return jsonError("Too many checks. Try again in a minute.", 429);
    if (data.action === "test") {
      if (!admin) return jsonError("Admin access required.", 403);
      return NextResponse.json({
        check: await checkLink(
          data.page,
          data.anchor,
          data.target,
          domainGate(db),
        ),
      });
    }
    if (data.action === "queue") {
      if (!data.partner && !admin) return jsonError("Choose a partner.", 400);
      const { data: batch, error } = await db
        .rpc("collabio_queue_link_batch", {
          p_owner: session.user.id,
          p_partnership: data.partner ?? null,
          p_live_only: data.liveOnly ?? false,
        })
        .single();
      if (error) throw error;
      return NextResponse.json(batch);
    }
    const { data: accessible, error } = await client
      .from("requests")
      .select("id")
      .eq("id", data.id)
      .maybeSingle();
    if (error) throw error;
    if (!accessible) return jsonError("Request unavailable.", 404);
    if (data.action !== "check" && !admin)
      return jsonError("Admin access required.", 403);
    if (
      data.action === "check" &&
      (await limited(db, `link-check:request:${data.id}`, 60, 1))
    ) {
      return jsonError("This request was checked within the last minute.", 429);
    }
    const [{ claimId, claims }, settings] = await Promise.all([
      claimLinks(db, 1, data.id),
      linkSettings(db),
    ]);
    if (!claims.length)
      return jsonError("A check is already running for this request.", 409);
    if (data.action === "confirm_removed" && !settings.alerts) {
      await db
        .from("request_link_health")
        .update({ claim_id: null, claim_until: null })
        .eq("claim_id", claimId);
      return jsonError("Turn on link checker alerts first.", 409);
    }
    if (
      data.action === "confirm_removed" &&
      !(
        claims[0].item.status === "live" &&
        claims[0].health.consecutive_not_found > 0 &&
        !claims[0].health.removal_alerted_at &&
        ["not_found", "page_gone"].includes(claims[0].health.link_status)
      )
    ) {
      await db
        .from("request_link_health")
        .update({ claim_id: null, claim_until: null })
        .eq("claim_id", claimId);
      return jsonError(
        "A confirmed page load with a missing link is required.",
        409,
      );
    }
    const result = await runLink(
      db,
      claims[0],
      claimId,
      settings,
      data.action,
      session.user.id,
    );
    if (!result.saved)
      return jsonError("The request changed. Refresh and try again.", 409);
    if (settings.alerts)
      after(() =>
        deliverLinkEmails(db).catch((error) =>
          console.error("Link mail delivery failed", errorCode(error)),
        ),
      );
    const { data: health } = await client
      .from("request_link_health")
      .select("*")
      .eq("request_id", data.id)
      .maybeSingle();
    return NextResponse.json({ check: result.check, health });
  } catch (error) {
    console.error("Link check failed", errorCode(error));
    after(() => reportWorkflowError("/api/link-checks", error));
    return jsonError("Could not complete the link check.", 500);
  }
}
