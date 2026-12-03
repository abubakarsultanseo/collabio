import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { z } from "zod";
import { AuthCard } from "@/components/app/auth-card";
import { ConnectAction } from "@/components/app/connect-action";
import { buttonVariants } from "@/components/ui/button";
import { createAdminClient } from "@/lib/supabase/admin";
import { getWorkspaceAccess } from "@/server/auth";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Partner profile | Collabio",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default async function ConnectPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  if (!z.string().uuid().safeParse(code).success) notFound();
  const [profile, access] = await Promise.all([
    createAdminClient().from("profiles").select("id,full_name").eq("connection_code", code)
      .eq("account_status", "active").is("deleted_at", null).maybeSingle(),
    getWorkspaceAccess(),
  ]);
  if (profile.error) throw profile.error;
  if (!profile.data) notFound();
  return <AuthCard title={profile.data.full_name} description="Collabio partner profile">
    {access.state === "active" ? (access.user.id === profile.data.id
      ? <p className="text-sm text-[var(--muted)]">This is your personal partner link.</p>
      : <ConnectAction code={code} action="request" label="Connect" />)
      : <Link href={`/login?next=${encodeURIComponent("/connect/" + code)}`} className={buttonVariants()}>Sign in to connect</Link>}
  </AuthCard>;
}
