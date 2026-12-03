import { requireUser } from "@/server/auth";
import { getProfile } from "@/server/profile";
import { createAdminClient } from "@/lib/supabase/admin";
import { InvitePartnerDialog } from "@/components/app/invite-partner-dialog";
import { PartnerTeamTabs, RemoveTeamAccess } from "@/components/app/partner-team-ui";

export default async function TeamPage() {
  const user = await requireUser();
  const profile = await getProfile(user.id);
  const isOwner = profile?.role === "admin";
  const db = createAdminClient();
  const [roster, invitations] = await Promise.all([
    isOwner
      ? db.from("collabio_team_members").select("member_id,joined_at,member:profiles!collabio_team_members_member_id_fkey(full_name,email)").eq("owner_id", user.id).order("joined_at")
      : db.from("collabio_team_members").select("member_id,joined_at,member:profiles!collabio_team_members_owner_id_fkey(full_name,email)").eq("member_id", user.id),
    isOwner ? db.from("invitations").select("id,email,full_name").eq("invited_by", user.id).eq("invitation_kind", "team")
      .eq("status", "pending").gt("expires_at", new Date().toISOString()).order("created_at", { ascending: false }) : Promise.resolve({ data: [], error: null }),
  ]);
  if (roster.error || invitations.error) throw roster.error ?? invitations.error;
  const members = (roster.data ?? []) as unknown as { member_id: string; member: { full_name: string; email: string } | null }[];
  return <main className="page-enter mx-auto max-w-6xl space-y-5">
    <PartnerTeamTabs current="team" />
    <header className="flex flex-wrap items-center justify-between gap-4">
      <div><h1 className="text-2xl font-bold">Team</h1>
      <p className="mt-1 text-sm text-[var(--muted)]">Team membership and invitations. Your partner network is personal.</p></div>
      {isOwner && <InvitePartnerDialog kind="team" />}
    </header>
    <section className="rounded-xl border border-[var(--border)] bg-[var(--card)] p-4">
      <h2 className="font-semibold">{isOwner ? "Team members" : "Your team"}</h2>
      {!members.length ? <p className="mt-3 text-sm text-[var(--muted)]">You have no team memberships yet.</p> :
      <ul className="mt-2 divide-y divide-[var(--border)]">
        {members.map((row) => <li key={row.member_id} className="flex flex-wrap items-center justify-between gap-3 py-3">
          <div><p className="font-medium">{row.member?.full_name ?? "Member"}</p>
            <p className="text-sm text-[var(--muted)]">{isOwner ? row.member?.email : "Team owner"}</p></div>
          {isOwner && <RemoveTeamAccess id={row.member_id} kind="member" name={row.member?.full_name ?? "this person"} />}
        </li>)}
      </ul>}
    </section>
    {isOwner && <section className="rounded-xl border border-[var(--border)] bg-[var(--card)] p-4">
      <h2 className="font-semibold">Pending invitations</h2>
      {!(invitations.data ?? []).length ? <p className="mt-3 text-sm text-[var(--muted)]">No pending team invitations.</p> :
      <ul className="mt-2 divide-y divide-[var(--border)]">
        {(invitations.data ?? []).map((invite) => <li key={invite.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
          <div><p className="font-medium">{invite.full_name}</p><p className="text-sm text-[var(--muted)]">{invite.email}</p></div>
          <RemoveTeamAccess id={invite.id} kind="invitation" name={invite.full_name} />
        </li>)}
      </ul>}
    </section>}
  </main>;
}
