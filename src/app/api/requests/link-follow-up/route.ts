import { NextResponse } from "next/server";
import { z } from "zod";
import { isSameOrigin } from "@/server/google-sign-in";
import { jsonError, limited, workflowSession } from "@/server/workflow-access";
import { sendCollabEmail } from "@/lib/email-notifications";

const input = z
  .object({
    id: z.string().uuid(),
    messageId: z.string().uuid(),
    message: z.string().trim().min(1).max(2000),
    email: z.boolean(),
    inApp: z.boolean(),
  })
  .refine((data) => data.email || data.inApp);

export async function POST(request: Request) {
  if (!isSameOrigin(request))
    return jsonError("Open Collabio and try again.", 403);
  const parsed = input.safeParse(await request.json().catch(() => null));
  if (!parsed.success)
    return jsonError("Enter a message and choose a delivery option.", 400);
  try {
    const session = await workflowSession();
    if (session?.profile.role !== "admin")
      return jsonError("Admin access required.", 403);
    const { id, messageId, message, email, inApp } = parsed.data;
    if (email && !process.env.RESEND_API_KEY)
      return jsonError(
        "Email delivery is not configured. You can send an in-app notification.",
        503,
      );
    if (await limited(session.db, "link-follow-up:" + session.user.id, 600, 10))
      return jsonError("Wait before sending another follow-up.", 429);
    const { data: result, error } = await session.db.rpc(
      "collabio_link_follow_up",
      {
        p_message: messageId,
        p_admin: session.user.id,
        p_request: id,
        p_body: message,
        p_notify: inApp,
        p_email: email,
      },
    );
    if (error) throw error;
    if (result === "already_processed")
      return NextResponse.json({ alreadyProcessed: true });
    if (!z.string().uuid().safeParse(result).success)
      return jsonError(
        "This request is no longer eligible for a follow-up.",
        409,
      );
    let emailSent = false;
    if (email) {
      const recipient = await session.db
        .from("profiles")
        .select("email,full_name")
        .eq("id", result)
        .eq("account_status", "active")
        .maybeSingle();
      if (recipient.data?.email) {
        emailSent =
          (await sendCollabEmail(session.db, {
            to: recipient.data.email,
            requestId: id,
            template: "link_follow_up",
            subject: "Collabio link follow-up",
            message,
            actorId: session.user.id,
            recipient: recipient.data.full_name,
          })) === true;
      }
    }
    return NextResponse.json({ inAppSent: inApp, emailSent });
  } catch {
    return jsonError("Could not send the follow-up.", 503);
  }
}
