import { NextResponse } from "next/server";
import { z } from "zod";
import { passwordHint, validAccountPassword } from "@/lib/account-password";
import { createClient } from "@/lib/supabase/server";
import { getWorkspaceAccess } from "@/server/auth";
import { isSameOrigin } from "@/server/google-sign-in";

const input = z.discriminatedUnion("action", [
  z.object({ action: z.literal("send_code") }),
  z.object({
    action: z.literal("save"),
    password: z.string().max(72).refine(validAccountPassword),
    nonce: z.string().min(1).max(128).optional(),
    currentPassword: z.string().min(1).max(256).optional(),
  }),
]);

const headers = { "Cache-Control": "no-store" };

function failure(
  error: string,
  status: number,
  field?: "nonce" | "currentPassword",
) {
  return NextResponse.json({ error, field }, { headers, status });
}

export async function POST(request: Request) {
  if (!isSameOrigin(request))
    return failure("Open your Collabio settings and try again.", 403);

  const parsed = input.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return failure(passwordHint, 400);

  try {
    const access = await getWorkspaceAccess();
    if (access.state === "auth_unavailable")
      return failure(
        "Collabio could not verify workspace access. Try again.",
        503,
      );
    if (access.state !== "active")
      return failure("Sign in to an active Collabio account first.", 401);

    const auth = await createClient();
    const { data, error: userError } = await auth.auth.getUser();
    if (userError && (userError.status ?? 0) >= 500)
      return failure("Collabio could not verify your session. Try again.", 503);
    const user = data.user;
    if (
      user?.id !== access.user.id ||
      !user.email_confirmed_at ||
      user.email?.toLowerCase() !== access.profile.email.toLowerCase()
    )
      return failure("Sign in again using your verified workspace email.", 403);

    if (parsed.data.action === "send_code") {
      const { error } = await auth.auth.reauthenticate();
      if (error)
        return failure(
          error.status === 429
            ? "Please wait before requesting another code."
            : "Could not send a code. Sign out and sign in with Google again, then retry.",
          error.status === 429 ? 429 : 503,
        );
      return NextResponse.json({ sent: true }, { headers });
    }

    const { password, nonce, currentPassword } = parsed.data;
    const { error } = await auth.auth.updateUser({
      password,
      ...(nonce ? { nonce } : {}),
      ...(currentPassword ? { current_password: currentPassword } : {}),
    });
    if (!error) return NextResponse.json({ saved: true }, { headers });
    if (
      error.code === "reauthentication_needed" ||
      error.code === "reauth_nonce_missing"
    )
      return failure("Verify your email to save the password.", 400, "nonce");
    if (
      error.code === "reauthentication_not_valid" ||
      error.code === "otp_expired"
    )
      return failure(
        "The verification code is invalid or expired. Try again or request a new code.",
        400,
        "nonce",
      );
    if (error.code === "invalid_credentials")
      return failure(
        "Enter your current Collabio password and try again.",
        400,
        "currentPassword",
      );
    if (error.code === "weak_password")
      return failure(
        "Choose a stronger password that meets your workspace policy.",
        400,
      );
    if (error.code === "same_password")
      return failure("Choose a password different from your current one.", 400);
    if (error.status === 429)
      return failure("Too many attempts. Wait a moment and try again.", 429);
    return failure(
      "Could not save the password. Try again or sign in again with Google.",
      503,
    );
  } catch {
    return failure("Could not save the password. Please try again.", 503);
  }
}
