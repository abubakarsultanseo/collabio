import { AccountPassword } from "@/components/app/account-password";
import { AutomationSettings } from "@/components/app/automation-settings";
import { AdminWorkflowSettings } from "@/components/app/workflow-settings";
import { createAdminClient } from "@/lib/supabase/admin";
import { linkSettings } from "@/server/link-checker";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { requireAdmin } from "@/server/auth";
import { getProfile } from "@/server/profile";
export default async function SettingsPage() {
  const user = await requireAdmin();
  const db = createAdminClient();
  const [profile, links, settings] = await Promise.all([
    getProfile(user.id),
    linkSettings(db),
    db
      .from("app_settings")
      .select("key,value")
      .in("key", [
        "email_actions_enabled",
        "email_action_days",
        "digest_default_hour",
        "backup_retention",
      ]),
  ]);
  const config = Object.fromEntries(
    (settings.data ?? []).map((row) => [row.key, row.value]),
  );
  const number = (key: string, fallback: number) =>
    typeof config[key] === "number" ? config[key] : fallback;
  return (
    <div className="page-enter mx-auto max-w-4xl space-y-5">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Settings</h1>
          <p className="text-[var(--muted)] mt-2 text-sm">
            Your Collabio account and workspace access.
          </p>
        </div>
        <form action="/auth/signout" method="post">
          <Button type="submit" variant="outline">
            Sign out
          </Button>
        </form>
      </header>
      <section className="os-card p-5 md:p-6">
        <h2 className="font-semibold">Profile</h2>
        <dl className="mt-4 grid gap-4 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-[var(--muted)]">Name</dt>
            <dd className="mt-1">{profile?.full_name ?? "—"}</dd>
          </div>
          <div>
            <dt className="text-[var(--muted)]">Email</dt>
            <dd className="mt-1">{user.email}</dd>
          </div>
          <div>
            <dt className="text-[var(--muted)]">Role</dt>
            <dd className="mt-1 capitalize">{profile?.role ?? "—"}</dd>
          </div>
          <div>
            <dt className="text-[var(--muted)]">Account status</dt>
            <dd className="mt-1 capitalize">
              {profile?.account_status ?? "—"}
            </dd>
          </div>
          <div>
            <dt className="text-[var(--muted)]">Timezone</dt>
            <dd className="mt-1">Asia/Karachi</dd>
          </div>
        </dl>
        <Link href="/profile" className="mt-4 inline-block text-sm underline">
          Personal preferences
        </Link>
      </section>
      {user.email && <AccountPassword email={user.email} />}
      <AutomationSettings />
      <AdminWorkflowSettings
        values={{
          email_actions_enabled: config.email_actions_enabled !== false,
          email_action_days: number("email_action_days", 7),
          digest_default_hour: number("digest_default_hour", 9),
          backup_retention: number("backup_retention", 8),
          link_checker: links,
        }}
      />
    </div>
  );
}
