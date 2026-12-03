import { NextResponse } from "next/server";
import { z } from "zod";
import { isSameOrigin } from "@/server/google-sign-in";
import { jsonError, workflowSession } from "@/server/workflow-access";

export async function DELETE(request: Request) {
  if (!isSameOrigin(request)) return jsonError("Invalid origin.", 403);
  try {
    const session = await workflowSession();
    if (!session || session.profile.role !== "admin") return jsonError("Owner access required.", 403);
    const URLparams = new URL(request.url).searchParams;
    const parsed = z.object({
      id: z.string().uuid(), kind: z.enum(["member", "invitation"]),
    }).safeParse(Object.fromEntries(URLparams));
    if (!parsed.success) return jsonError("Choose a valid member or invitation.", 400);
    const { id, kind } = parsed.data;
    const result = kind === "member"
      ? await session.db.from("collabio_team_members").delete().eq("owner_id", session.user.id).eq("member_id", id)
      : await session.db.from("invitations").update({ status: "revoked", revoked_at: new Date().toISOString() })
        .eq("invited_by", session.user.id).eq("invitation_kind", "team").eq("status", "pending").eq("id", id);
    if (result.error) throw result.error;
    return NextResponse.json({ success: true });
  } catch {
    return jsonError("Could not update the team.", 500);
  }
}
