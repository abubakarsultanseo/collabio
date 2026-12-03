import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { isSameOrigin } from "@/server/google-sign-in";
import { shareLifetimeMs, shareTokenHash } from "@/server/request-shares";
import { jsonError, limited, workflowSession } from "@/server/workflow-access";

const input = z.object({
  requestId: z.string().uuid(),
  action: z.enum(["create", "revoke"]),
});

export async function POST(request: Request) {
  if (!isSameOrigin(request)) return jsonError("Invalid origin.", 403);
  try {
    const session = await workflowSession();
    if (!session) return jsonError("Sign in to continue.", 401);
    const parsed = input.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return jsonError("Choose a request.", 400);
    const { requestId, action } = parsed.data;
    const client = await createClient();
    const { data, error } = await client.from("requests").select("id")
      .eq("id", requestId)
      .or(`sender_id.eq.${session.user.id},receiver_id.eq.${session.user.id}`)
      .maybeSingle();
    if (error) throw error;
    if (!data) return jsonError("Request unavailable.", 404);
    if (action === "revoke") {
      const removed = await session.db.from("collabio_request_shares").delete()
        .eq("request_id", requestId);
      if (removed.error) throw removed.error;
      return NextResponse.json({ revoked: true }, { headers: { "Cache-Control": "no-store" } });
    }
    if (await limited(session.db, `request-share:${session.user.id}`, 60, 15))
      return jsonError("Wait a minute before creating more links.", 429);
    const token = randomBytes(32).toString("base64url");
    const expiresAt = new Date(Date.now() + shareLifetimeMs).toISOString();
    const saved = await session.db.from("collabio_request_shares").upsert({
      request_id: requestId, created_by: session.user.id, token_hash: shareTokenHash(token),
      expires_at: expiresAt, created_at: new Date().toISOString(),
    });
    if (saved.error) throw saved.error;
    return NextResponse.json({ path: "/share/" + token, expiresAt }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return jsonError("Could not update the shared link.", 500);
  }
}
