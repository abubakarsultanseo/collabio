import { NextResponse } from "next/server";
import { z } from "zod";
import { isSameOrigin } from "@/server/google-sign-in";
import { jsonError, limited, workflowSession } from "@/server/workflow-access";

const fields = z.object({
  action: z.enum(["request", "accept", "decline"]),
  code: z.string().uuid(),
});

export async function POST(request: Request) {
  if (!isSameOrigin(request)) return jsonError("Invalid origin.", 403);
  try {
    const session = await workflowSession();
    if (!session) return jsonError("Sign in to continue.", 401);
    const input = fields.safeParse(await request.json().catch(() => null));
    if (!input.success) return jsonError("Check the connection link.", 400);
    if (await limited(session.db, `partner-connection:${session.user.id}`, 60, 12))
      return jsonError("Wait a minute before trying again.", 429);
    const { data, error } = await session.db.rpc("collabio_connect_accounts", {
      p_user: session.user.id, p_code: input.data.code, p_action: input.data.action,
    });
    if (error) return jsonError("This connection is unavailable.", 404);
    return NextResponse.json({ partnershipId: data });
  } catch {
    return jsonError("Could not update the connection.", 500);
  }
}
