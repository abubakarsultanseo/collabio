import { NextResponse } from "next/server";
import { randomBytes, createHash } from "node:crypto";
import { Resend } from "resend";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient, getAuthUser } from "@/lib/supabase/server";
import { collabioUrl, renderCollabioEmail } from "@/lib/email-template";
import { z } from "zod";
import { googleOrigin, isSameOrigin } from "@/server/google-sign-in";
import { limited } from "@/server/workflow-access";
import { invitationSchema } from "@/validations/invitation";

export async function POST(request: Request) {
  try {
    const auth = await createClient();
    const {
      data: { user },
    } = await getAuthUser(auth);
    if (!user)
      return NextResponse.json(
        { error: "Authentication required." },
        { status: 401 },
      );
    const { data: profile, error: profileError } = await auth
      .from("profiles")
      .select("role,account_status,full_name")
      .eq("id", user.id)
      .maybeSingle();
    if (profileError) throw profileError;
    if (profile?.account_status !== "active" || !isSameOrigin(request))
      return NextResponse.json({ error: "Active account required." }, { status: 403 });

    const submitted = await request.json().catch(() => null);
    const parsed = invitationSchema.safeParse(submitted);
    const options = z.object({
      restoredUserId: z.string().uuid().optional(),
      kind: z.enum(["partner", "team"]).default("partner"),
    }).safeParse(submitted);
    if (!parsed.success || !options.success)
      return NextResponse.json({ error: "Check the invitation details." }, { status: 400 });
    const { kind, restoredUserId } = options.data;
    const admin = createAdminClient();
    if (profile.role !== "admin") {
      const team = await admin.from("collabio_team_members").select("owner_id")
        .eq("member_id", user.id).maybeSingle();
      if (team.error) throw team.error;
      const owner = team.data && await admin.from("profiles").select("id")
        .eq("id", team.data.owner_id).eq("role", "admin").eq("account_status", "active")
        .is("deleted_at", null).maybeSingle();
      if (kind !== "partner" || restoredUserId || !owner || !owner.data)
        return NextResponse.json({ error: "Only the team owner can invite team members." }, { status: 403 });
    }
    if (await limited(admin, "workspace-invites:" + user.id, 600, 10))
      return NextResponse.json({ error: "Please wait before sending more invitations." }, { status: 429 });
    const resendKey = process.env.RESEND_API_KEY;
    const input = parsed.data;
    const email = input.email.toLowerCase();
    const { data: existing, error: existingError } = await admin
      .from("profiles")
      .select("id,account_status,deleted_at,role")
      .eq("email", email)
      .maybeSingle();
    if (existingError) throw existingError;
    if (existing?.deleted_at)
      return NextResponse.json(
        { error: "This email belongs to a deleted partner account." },
        { status: 409 },
      );

    if (restoredUserId) {
      if (
        !isSameOrigin(request) ||
        kind !== "partner" || existing?.id !== restoredUserId ||
        existing?.role !== "partner" ||
        existing?.account_status !== "active"
      )
        return NextResponse.json(
          { error: "Restored partner unavailable." },
          { status: 403 },
        );
      if (await limited(admin, "partner-reinvite:" + user.id, 600, 6))
        return NextResponse.json(
          { error: "Please wait before sending another invitation." },
          { status: 429 },
        );
      const [restoration, workspace] = await Promise.all([
        admin
          .from("request_activity")
          .select("id")
          .eq("partner_id", existing.id)
          .eq("action_type", "partner_restored")
          .limit(1),
        admin
          .from("listed_partnerships")
          .select("id")
          .or(
            `and(user_a_id.eq.${user.id},user_b_id.eq.${existing.id}),and(user_b_id.eq.${user.id},user_a_id.eq.${existing.id})`,
          )
          .limit(1),
      ]);
      if (restoration.error || workspace.error)
        throw new Error("Could not verify restored workspace.");
      if (!restoration.data?.length || !workspace.data?.length)
        return NextResponse.json(
          {
            error:
              "An active workspace with this restored partner is required.",
          },
          { status: 409 },
        );
    }
    if (email === user.email?.toLowerCase() || existing?.role === "admin")
      return NextResponse.json({ error: "Choose another account." }, { status: 409 });

    const { data: oldInvite, error: oldInviteError } = await admin
      .from("invitations")
      .select("id")
      .eq("email", email)
      .eq("status", "pending")
      .eq("invited_by", user.id)
      .eq("invitation_kind", kind)
      .maybeSingle();
    if (oldInviteError) throw oldInviteError;
    if (oldInvite) {
      const { error: expireError } = await admin
        .from("invitations")
        .update({ status: "expired" })
        .eq("id", oldInvite.id);
      if (expireError) throw expireError;
    }

    const token = randomBytes(32).toString("base64url");
    const tokenHash = createHash("sha256").update(token).digest("hex");
    const hours = Math.min(
      168,
      Math.max(1, Number(process.env.INVITATION_EXPIRY_HOURS ?? 48)),
    );
    const expiresAt = new Date(Date.now() + hours * 3600000).toISOString();
    const { error: inviteError } = await admin
      .from("invitations")
      .insert({
        email,
        full_name: input.name,
        company: input.company || null,
        website: input.website || null,
        token_hash: tokenHash,
        expires_at: expiresAt,
        invited_by: user.id,
        invitation_kind: kind,
        status: "pending",
      });
    if (inviteError) throw inviteError;

    const pathname = `/accept-invitation?token=${token}`;
    const link = collabioUrl(pathname) ?? new URL(pathname, googleOrigin(request)).toString();
    const title = kind === "team" ? "Join the team on Collabio" : "You are invited to Collabio";
    const sent = resendKey ? await new Resend(resendKey).emails.send({
      from: process.env.EMAIL_FROM ?? "Collabio <partners@collabio.online>",
      to: email,
      subject: title,
      ...renderCollabioEmail({
        title,
        recipient: input.name,
        message: `${profile.full_name || "A Collabio member"} sent you a ${kind === "team" ? "team" : "partner"} invitation. Open it with the Google account for this email within ${hours} hours.`,
        href: link,
        action: "Accept invitation",
      }),
    }).catch(() => null) : null;
    return NextResponse.json({ success: true, invitationUrl: link, emailed: !!sent?.data && !sent.error },
      { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Unexpected server error.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
