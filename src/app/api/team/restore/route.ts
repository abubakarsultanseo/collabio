import { NextResponse } from "next/server";
import { z } from "zod";
import { isSameOrigin } from "@/server/google-sign-in";
import { jsonError, limited, workflowSession } from "@/server/workflow-access";

export async function POST(request: Request) {
  if (!isSameOrigin(request))
    return jsonError("Open Team & Invitations and try again.", 403);
  try {
    const session = await workflowSession();
    if (session?.profile.role !== "admin")
      return jsonError("Admin access required.", 403);
    const parsed = z
      .object({ userId: z.string().uuid() })
      .safeParse(await request.json().catch(() => null));
    if (!parsed.success) return jsonError("Choose a deleted partner.", 400);
    if (
      await limited(session.db, "partner-restore:" + session.user.id, 600, 10)
    )
      return jsonError("Wait before restoring another partner.", 429);
    const { data: target, error: targetError } = await session.db
      .from("profiles")
      .select("id")
      .eq("id", parsed.data.userId)
      .eq("private_directory", false)
      .maybeSingle();
    if (targetError) throw targetError;
    if (!target) return jsonError("Deleted partner not found.", 404);
    const { data, error } = await session.db.rpc("restore_collabio_partner", {
      p_admin: session.user.id,
      p_partner: parsed.data.userId,
    });
    if (error) throw error;
    if (data === "auth_missing")
      return jsonError(
        "The original login is missing or blocked. Check the account in Supabase before restoring.",
        409,
      );
    if (data !== "restored" && data !== "already_active")
      return jsonError("Deleted partner not found.", 404);
    return NextResponse.json(
      { restored: data === "restored" },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch {
    return jsonError("Could not restore the partner.", 503);
  }
}
