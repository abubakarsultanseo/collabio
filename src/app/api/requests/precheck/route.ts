import { NextResponse } from "next/server";
import { z } from "zod";
import { httpUrl } from "@/lib/request-input";
import { checkLink, safePageUrl } from "@/server/link-inspection";
import { isSameOrigin } from "@/server/google-sign-in";
import { jsonError, limited, workflowSession } from "@/server/workflow-access";
import { linkCheckExplanation } from "@/lib/live-link-review";

const input = z.object({
  partnershipId: z.string().uuid(),
  page: httpUrl,
  target: httpUrl,
  anchor: z.string().trim().min(1).max(500),
});

export async function POST(request: Request) {
  if (!isSameOrigin(request))
    return jsonError("Open Collabio and try again.", 403);
  const parsed = input.safeParse(await request.json().catch(() => null));
  if (!parsed.success)
    return jsonError("Enter a placement page, target link, and anchor.", 400);
  try {
    const session = await workflowSession();
    if (!session) return jsonError("Sign in to continue.", 401);
    const { page, target, anchor, partnershipId } = parsed.data;
    const workspace = await session.db
      .from("listed_partnerships")
      .select("id,user_a_id,user_b_id")
      .eq("id", partnershipId)
      .maybeSingle();
    if (workspace.error) throw workspace.error;
    if (
      !workspace.data ||
      ![workspace.data.user_a_id, workspace.data.user_b_id].includes(
        session.user.id,
      )
    )
      return jsonError("Workspace unavailable.", 404);
    if (session.profile.role !== "admin") {
      const { data, error } = await session.db
        .from("partner_permissions")
        .select("add_new_requests")
        .eq("partner_id", session.user.id)
        .maybeSingle();
      if (error) throw error;
      if (data?.add_new_requests === false)
        return jsonError("Request creation is unavailable.", 403);
    }
    if (await limited(session.db, "precheck:" + session.user.id, 60, 8))
      return jsonError("Wait before checking this page again.", 429);
    try {
      safePageUrl(page);
    } catch {
      return jsonError("Use a public website URL.", 400);
    }
    const check = await checkLink(page, anchor, target, undefined, true);
    const observed = check.result === "redirected" ? check.match : check.result;
    const readable =
      check.httpStatus === 200 && check.result !== "unverifiable";
    return NextResponse.json(
      {
        readable,
        noindex: check.noindex ?? false,
        canonicalDiffers: !!check.canonicalUrl,
        targetPresent: [
          "verified",
          "verified_anchor_changed",
          "verified_nofollow",
        ].includes(observed ?? ""),
        anchorPresent: readable && !!check.anchorPresent,
        explanation: readable
          ? undefined
          : check.result === "page_gone"
            ? "The placement page could not be found."
            : linkCheckExplanation(check.error, check.httpStatus),
      },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch {
    return jsonError("Could not check this page.", 503);
  }
}
