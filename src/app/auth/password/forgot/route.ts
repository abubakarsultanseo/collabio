import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { googleOrigin, isSameOrigin } from "@/server/google-sign-in";
import { recoveryClient, recoveryHeaders } from "@/server/password-recovery";
import { limited } from "@/server/workflow-access";

const emailInput = z.object({
  email: z.string().trim().email().max(254).toLowerCase(),
});

export async function POST(request: Request) {
  const reply = (error: string, status: number) =>
    NextResponse.json({ error }, { status, headers: recoveryHeaders });
  if (!isSameOrigin(request))
    return reply("Open the Collabio sign-in page and try again.", 403);
  const parsed = emailInput.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return reply("Enter a valid email address.", 400);
  try {
    const email = parsed.data.email;
    const identifier = createHash("sha256").update(email).digest("hex");
    const admin = createAdminClient();
    const address =
      request.headers.get("x-vercel-forwarded-for") ??
      request.headers.get("x-real-ip") ??
      "local";
    const addressHash = createHash("sha256")
      .update(address.slice(0, 128))
      .digest("hex");
    const throttled = await limited(
      admin,
      "password-recovery-ip:" + addressHash,
      600,
      20,
    );
    if (throttled) return reply("Wait a few minutes before trying again.", 429);
    if (!(await limited(admin, "password-recovery:" + identifier, 900, 3))) {
      const auth = await recoveryClient(request);
      await auth.auth.resetPasswordForEmail(email, {
        redirectTo: googleOrigin(request) + "/auth/password/recover",
      });
    }
    return NextResponse.json({ sent: true }, { headers: recoveryHeaders });
  } catch {
    return reply(
      "Password reset is temporarily unavailable. Try again in a few minutes.",
      503,
    );
  }
}
