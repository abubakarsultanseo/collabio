import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { z } from "zod";
import { passwordHint, validAccountPassword } from "@/lib/account-password";
import { googleOrigin, isSameOrigin } from "@/server/google-sign-in";
import {
  isActiveRecoveryAccount,
  recoveryClient,
  recoveryCookie,
  recoveryHeaders,
  recoveryPath,
} from "@/server/password-recovery";

export async function GET(request: Request) {
  const origin = googleOrigin(request);
  const invalid = () =>
    NextResponse.redirect(origin + "/reset-password?expired=1", {
      headers: recoveryHeaders,
    });
  const code = z
    .string()
    .min(12)
    .max(256)
    .safeParse(new URL(request.url).searchParams.get("code"));
  if (!code.success) return invalid();
  try {
    const auth = await recoveryClient(request);
    const { data, error } = await auth.auth.exchangeCodeForSession(code.data);
    if (
      error ||
      !("redirectType" in data) ||
      data.redirectType !== "recovery" ||
      !(await isActiveRecoveryAccount(auth, data.user))
    ) {
      if (data.session) await auth.auth.signOut({ scope: "local" });
      return invalid();
    }
    (await cookies()).set(recoveryCookie, data.user.id, {
      httpOnly: true,
      secure: origin.startsWith("https:"),
      sameSite: "lax",
      path: recoveryPath,
      maxAge: 900,
    });
    return NextResponse.redirect(origin + "/reset-password", {
      headers: recoveryHeaders,
    });
  } catch {
    return invalid();
  }
}

export async function POST(request: Request) {
  const reply = (error: string, status: number) =>
    NextResponse.json({ error }, { status, headers: recoveryHeaders });
  if (!isSameOrigin(request))
    return reply("Open the reset link and try again.", 403);
  const parsed = z
    .object({ password: z.string().max(72).refine(validAccountPassword) })
    .safeParse(await request.json().catch(() => null));
  if (!parsed.success) return reply(passwordHint, 400);
  try {
    const store = await cookies();
    const expected = store.get(recoveryCookie)?.value;
    if (!expected)
      return reply("This reset link has expired. Request a fresh one.", 401);
    const auth = await recoveryClient(request);
    const { data, error } = await auth.auth.getUser();
    if (
      error ||
      data.user?.id !== expected ||
      !(await isActiveRecoveryAccount(auth, data.user))
    )
      return reply("This reset link has expired. Request a fresh one.", 401);
    const result = await auth.auth.updateUser({
      password: parsed.data.password,
    });
    if (result.error) {
      if (result.error.code === "same_password")
        return reply("Choose a password different from your current one.", 400);
      if (result.error.code === "weak_password")
        return reply("Choose a stronger password.", 400);
      return reply(
        "Could not save the new password. Request a fresh link and try again.",
        400,
      );
    }
    store.set(recoveryCookie, "", {
      path: recoveryPath,
      maxAge: 0,
      httpOnly: true,
    });
    await auth.auth.signOut({ scope: "local" }).catch(() => {});
    return NextResponse.json({ saved: true }, { headers: recoveryHeaders });
  } catch {
    return reply(
      "Password reset is temporarily unavailable. Try again in a few minutes.",
      503,
    );
  }
}
