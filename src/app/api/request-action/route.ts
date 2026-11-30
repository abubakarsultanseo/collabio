import { z } from "zod";
import { after, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { actionLabels, inspectEmailAction } from "@/server/email-actions";
import { sendCollabEmail } from "@/lib/email-notifications";
import { httpUrl } from "@/lib/request-input";
import { errorCode, jsonError, limited } from "@/server/workflow-access";

const input = z.object({
  token: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
  mode: z.enum(["preview", "confirm"]),
  reason: z.string().trim().min(1).max(2000).optional(),
  liveUrl: httpUrl.optional(),
});
const invalid = () => jsonError("This link is no longer valid.", 404);

export async function POST(request: Request) {
  try {
    const parsed = input.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return invalid();
    const { token, mode, reason, liveUrl } = parsed.data;
    const db = createAdminClient();
    const ip = request.headers.get("x-real-ip")?.slice(0, 100) || "unknown";
    if (
      (await limited(db, `email-action:ip:${ip}`, 60, 50)) ||
      (await limited(db, `email-action:token:${token}`, 60, 15))
    ) {
      return jsonError("Try again in a minute.", 429);
    }
    const details = await inspectEmailAction(db, token);
    if (!details) return invalid();
    const { row, action, hash, recipient } = details;
    const needsUrl =
      action === "live" && row.request_type === "guest_post" && !row.live_url;
    if (mode === "preview")
      return NextResponse.json(
        {
          number: row.partner_request_number,
          anchor: row.anchor_text,
          label: actionLabels[action],
          needsUrl,
          needsReason: action === "rejected",
        },
        { headers: { "Cache-Control": "no-store" } },
      );
    if ((needsUrl && !liveUrl) || (action === "rejected" && !reason)) {
      return jsonError("Complete the required fields.", 400);
    }
    const { data, error } = await db.rpc("collabio_use_email_action", {
      p_hash: hash,
      p_reason: reason ?? null,
      p_live_url: liveUrl ?? null,
    });
    if (error) throw error;
    if (!data) return invalid();
    after(async () => {
      const { data: sender } = await db
        .from("profiles")
        .select("email,full_name")
        .eq("id", row.sender_id)
        .eq("account_status", "active")
        .maybeSingle();
      if (!sender) return;
      await sendCollabEmail(db, {
        to: sender.email,
        recipient: sender.full_name,
        requestId: row.id,
        actorId: recipient,
        template: "status_changed",
        subject: "Collabio request status changed",
        message: "Request status updated via email.",
        fromStatus: row.status,
        toStatus: action,
        reason,
      });
    });
    return NextResponse.json({
      href: `/requests?view=received&partner=${row.partnership_id}&request=${row.id}`,
    });
  } catch (error) {
    console.error("Email action failed", errorCode(error));
    return invalid();
  }
}
