import { PushSettings } from "@/components/app/push-settings";
import { AccountPassword } from "@/components/app/account-password";
import { KeyboardShortcutPreference } from "@/components/app/keyboard-shortcuts";
import Link from "next/link";
import { getProfile } from "@/server/profile";
import { requireUser } from "@/server/auth";
import { createClient } from "@/lib/supabase/server";
import { PersonalWorkflowSettings } from "@/components/app/workflow-settings";

export default async function ProfilePage() {
  const user = await requireUser();
  const [client, profile] = await Promise.all([
    createClient(),
    getProfile(user.id),
  ]);
  const { data } = await client
    .from("collabio_user_preferences")
    .select("*")
    .eq("user_id", user.id)
    .maybeSingle();
  return (
    <section className="mx-auto max-w-3xl space-y-4">
      <h1 className="text-2xl font-bold">Profile &amp; preferences</h1>
      {user.email && <AccountPassword email={user.email} />}
      <KeyboardShortcutPreference />
      <PushSettings userId={user.id} />
      {profile?.role === "admin" && (
        <Link className="block underline" href="/ai-request-creator">
          AI Request Creator
        </Link>
      )}
      <PersonalWorkflowSettings values={data ?? undefined} />
    </section>
  );
}
