import { requireUser } from "@/server/auth";
import { getProfile } from "@/server/profile";
import { createAdminClient } from "@/lib/supabase/admin";
import PartnershipsWorkspace from "@/components/partnerships-workspace";
import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
export default async function PartnershipsPage() {
  const user = await requireUser();
  const profile = await getProfile(user.id);
  const isAdmin = profile?.role === "admin";
  const db = createAdminClient();
  const partnershipQuery = db
    .from("listed_partnerships")
    .select("id,name,user_a_id,user_b_id,created_at")
    .order("created_at", { ascending: false });
  const [{ data: partnerships }, { data: people }] = await Promise.all([
    isAdmin
      ? partnershipQuery
      : partnershipQuery.or(`user_a_id.eq.${user.id},user_b_id.eq.${user.id}`),
    isAdmin
      ? db
          .from("profiles")
          .select("id,full_name,email")
          .eq("role", "partner")
          .eq("account_status", "active")
          .order("full_name")
          .limit(250)
      : Promise.resolve({ data: [] }),
  ]);
  return (
    <div className="page-enter mx-auto max-w-6xl space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">Partners</h1>
          <p className="text-[var(--muted)] mt-2 text-sm">
            Open a shared workspace to manage requests with a partner.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href="/partners" className={buttonVariants({ variant: "outline" })}>Saved partner sites</Link>
          {isAdmin && <Link href="#create-workspace" className={buttonVariants()}>Create workspace</Link>}
        </div>
      </header>
      <PartnershipsWorkspace
        people={people ?? []}
        partnerships={partnerships ?? []}
        currentUserId={user.id}
        isAdmin={isAdmin}
      />
    </div>
  );
}
