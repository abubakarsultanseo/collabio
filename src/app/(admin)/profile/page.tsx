import { AccountPassword } from "@/components/app/account-password";
import { requireUser } from "@/server/auth";
import { createClient } from "@/lib/supabase/server";
import { PersonalWorkflowSettings } from "@/components/app/workflow-settings";

export default async function ProfilePage() {
  const user = await requireUser();
  const client = await createClient();
  const { data } = await client
    .from("collabio_user_preferences")
    .select("*")
    .eq("user_id", user.id)
    .maybeSingle();
  return (
    <section className="mx-auto max-w-3xl space-y-4">
      <h1 className="text-2xl font-bold">Profile &amp; preferences</h1>
      {user.email && <AccountPassword email={user.email} />}
      <PersonalWorkflowSettings values={data ?? undefined} />
    </section>
  );
}
