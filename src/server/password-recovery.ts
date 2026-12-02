import { createServerClient, type CookieOptions } from "@supabase/ssr";
import type { User } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { googleOrigin } from "@/server/google-sign-in";

export const recoveryCookie = "collabio-password-recovery";
export const recoveryPath = "/auth/password";
export const recoveryHeaders = {
  "Cache-Control": "no-store",
  "Referrer-Policy": "no-referrer",
};

export async function recoveryClient(request: Request) {
  const store = await cookies();
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) throw new Error("Authentication is unavailable.");
  return createServerClient(url, key, {
    cookieOptions: {
      name: "collabio-recovery-session",
      path: recoveryPath,
      maxAge: 1800,
      httpOnly: true,
      sameSite: "lax",
      secure: googleOrigin(request).startsWith("https:"),
    },
    cookies: {
      getAll: () => store.getAll(),
      setAll: (
        batch: { name: string; value: string; options: CookieOptions }[],
      ) =>
        batch.forEach(({ name, value, options }) =>
          store.set(name, value, {
            ...options,
            maxAge: options.maxAge === 0 ? 0 : 1800,
          }),
        ),
    },
  });
}

export async function isActiveRecoveryAccount(
  auth: Awaited<ReturnType<typeof recoveryClient>>,
  user?: User | null,
) {
  if (!user?.email_confirmed_at) return false;
  const email = user.email?.toLowerCase();
  if (!email) return false;
  const { data, error } = await auth
    .from("profiles")
    .select("email, account_status, deleted_at")
    .eq("id", user.id)
    .maybeSingle();
  return (
    !error &&
    data?.account_status === "active" &&
    !data.deleted_at &&
    data.email.toLowerCase() === email
  );
}
