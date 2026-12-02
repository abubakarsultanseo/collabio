import { NextResponse } from "next/server";
import { randomBytes, createHash } from "node:crypto";
import { Resend } from "resend";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient, getAuthUser } from "@/lib/supabase/server";
import { collabioUrl, renderCollabioEmail } from "@/lib/email-template";
import { z } from "zod";
import { isSameOrigin } from "@/server/google-sign-in";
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
    if (profile?.role !== "admin" || profile.account_status !== "active")
      return NextResponse.json(
        { error: "Admin access required." },
        { status: 403 },
      );

    const submitted = await request.json();
    const parsed = invitationSchema.safeParse(submitted);
    const reinvite = z
      .object({ restoredUserId: z.string().uuid().optional() })
      .safeParse(submitted);
    if (!reinvite.success)
      return NextResponse.json(
        { error: "Invalid restored partner." },
        { status: 400 },
      );
    if (!parsed.success)
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ?? "Invalid invitation details.",
        },
        { status: 400 },
      );
    const appUrl = collabioUrl("/");
    if (!appUrl)
      return NextResponse.json(
        {
          error:
            "NEXT_PUBLIC_SITE_URL (or NEXT_PUBLIC_APP_URL) is not configured.",
        },
        { status: 503 },
      );
    const resendKey = process.env.RESEND_API_KEY;
    if (!resendKey)
      return NextResponse.json(
        { error: "RESEND_API_KEY is not configured." },
        { status: 503 },
      );

    const input = parsed.data;
    const admin = createAdminClient();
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
    let reinviting = false;
    if (reinvite.data.restoredUserId) {
      if (
        !isSameOrigin(request) ||
        existing?.id !== reinvite.data.restoredUserId ||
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
      reinviting = !!restoration.data?.length && !!workspace.data?.length;
      if (!reinviting)
        return NextResponse.json(
          {
            error:
              "An active workspace with this restored partner is required.",
          },
          { status: 409 },
        );
    }
    if (existing?.account_status === "active" && !reinviting)
      return NextResponse.json(
        { error: "An active account already exists for this email." },
        { status: 409 },
      );

    const { data: oldInvite, error: oldInviteError } = await admin
      .from("invitations")
      .select("id")
      .eq("email", email)
      .eq("status", "pending")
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
    const { data: invite, error: inviteError } = await admin
      .from("invitations")
      .insert({
        email,
        full_name: input.name,
        company: input.company || null,
        website: input.website || null,
        token_hash: tokenHash,
        expires_at: expiresAt,
        invited_by: user.id,
        status: "pending",
      })
      .select("id")
      .single();
    if (inviteError) throw inviteError;

    const resend = new Resend(resendKey);
    const link = collabioUrl(`/accept-invitation?token=${token}`);
    const sent = await resend.emails.send({
      from: process.env.EMAIL_FROM ?? "Collabio <partners@collabio.online>",
      ...(process.env.EMAIL_REPLY_TO
        ? { replyTo: process.env.EMAIL_REPLY_TO }
        : {}),
      to: email,
      subject: "You are invited to Collabio",
      ...renderCollabioEmail({
        title: "You're invited to Collabio",
        recipient: input.name,
        message: `${profile.full_name || "A Collabio admin"} invited you to collaborate on Collabio. Accept your invitation using this Google email address. Your invitation is valid for ${hours} hours.`,
        href: link,
        action: "Accept Invitation",
      }),
    });
    if (sent.error) {
      await admin
        .from("invitations")
        .update({ status: "email_failed" })
        .eq("id", invite.id);
      throw new Error(sent.error.message);
    }
    return NextResponse.json({ success: true });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Unexpected server error.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
