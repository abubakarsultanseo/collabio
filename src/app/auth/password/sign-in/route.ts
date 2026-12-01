import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { z } from "zod";
import { returnPath } from "@/lib/return-path";
import { createClient, type CookieWrite } from "@/lib/supabase/server";
import { isSameOrigin } from "@/server/google-sign-in";

const input = z.object({
  email: z.string().trim().email().max(254).toLowerCase(),
  password: z.string().min(1).max(256),
  next: z.string().max(2048).optional().transform(returnPath),
});

const headers = { "Cache-Control": "no-store" };
const invalid =
  "Could not sign in with that email and password. If you haven't set a Collabio password, use Continue with Google.";

function failure(error: string, status: number) {
  return NextResponse.json({ error }, { headers, status });
}

export async function POST(request: Request) {
  if (!isSameOrigin(request))
    return failure("Open the Collabio sign-in page and try again.", 403);

  const parsed = input.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return failure(invalid, 400);

  try {
    const { email, password, next } = parsed.data;
    const store = await cookies();
    const pending: CookieWrite[] = [];
    // Keep the new session off the browser until workspace access is verified.
    const auth = await createClient((batch) => pending.push(...batch));
    const { data, error } = await auth.auth.signInWithPassword({
      email,
      password,
    });
    if (error || !data.user || !data.session) {
      if (error?.status === 429)
        return failure("Too many attempts. Wait a moment and try again.", 429);
      if (
        error?.code === "email_provider_disabled" ||
        (error?.status ?? 0) >= 500
      )
        return failure(
          "Password sign-in is unavailable right now. Use Continue with Google.",
          503,
        );
      return failure(invalid, 401);
    }

    const { data: profile, error: lookupError } = await auth
      .from("profiles")
      .select("email,account_status")
      .eq("id", data.user.id)
      .maybeSingle();
    if (
      lookupError ||
      profile?.account_status !== "active" ||
      !data.user.email_confirmed_at ||
      profile.email.toLowerCase() !== email ||
      data.user.email?.toLowerCase() !== email
    ) {
      await auth.auth.signOut({ scope: "local" }).catch(() => {});
      return lookupError
        ? failure("Collabio could not verify workspace access. Try again.", 503)
        : failure(invalid, 403);
    }

    for (const { name, value, options } of pending)
      store.set(name, value, options);
    return NextResponse.json({ next }, { headers });
  } catch {
    return failure("Collabio could not complete sign-in. Try again.", 503);
  }
}
