import Link from "next/link";
import { requireUser } from "@/server/auth";
import { getProfile } from "@/server/profile";
import { createAdminClient } from "@/lib/supabase/admin";
import { partnershipScope } from "@/server/partnership-scope";
import SeoPartnersWorkspace from "@/components/seo-partners-workspace";
import TeamAdminPanel from "@/components/team-admin-panel";
import { InvitePartnerDialog } from "@/components/app/invite-partner-dialog";
import { PartnerTeamTabs, ProfileLinkButton } from "@/components/app/partner-team-ui";
import { ConnectAction } from "@/components/app/connect-action";

export default async function PartnersPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; site?: string }>;
}) {
  const [user, query] = await Promise.all([requireUser(), searchParams]);
  const db = createAdminClient();
  const [profile, personal, pending, membership, connected] = await Promise.all([
    getProfile(user.id),
    db.from("profiles").select("connection_code").eq("id", user.id).single(),
    db.from("collabio_connection_requests").select("id,sender:profiles!collabio_connection_requests_sender_id_fkey(full_name)")
      .eq("receiver_id", user.id).order("created_at", { ascending: false }),
    db.from("collabio_team_members").select("owner_id").eq("member_id", user.id).maybeSingle(),
    db.from("listed_partnerships").select("id,user_a_id,a:profiles!partnerships_user_a_id_fkey(full_name),b:profiles!partnerships_user_b_id_fkey(full_name)")
      .or(partnershipScope(user.id, "partner")).order("created_at", { ascending: false }),
  ]);
  if (personal.error || pending.error || membership.error || connected.error)
    throw personal.error ?? pending.error ?? membership.error ?? connected.error;
  const requests = (pending.data ?? []) as unknown as { id: string; sender: { full_name: string } }[];
  const partners = (connected.data ?? []) as unknown as { id: string; user_a_id: string; a: { full_name: string }; b: { full_name: string } }[];
  const isOwner = profile?.role === "admin";
  return <div className="mx-auto max-w-7xl space-y-5">
    <PartnerTeamTabs current="partners" />
    <section className="space-y-4 rounded-xl border border-[var(--border)] bg-[var(--card)] p-4">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div><h2 className="font-semibold">Connected partners</h2>
          <p className="mt-1 text-sm text-[var(--muted)]">Share your personal link so a signed-in partner can request a connection.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <ProfileLinkButton code={personal.data.connection_code} />
          {(isOwner || membership.data) && <InvitePartnerDialog />}
        </div>
      </header>
      {requests.length > 0 && <div>
        <h3 className="text-sm font-medium">Connection requests</h3>
        <ul className="mt-2 divide-y divide-[var(--border)]">
          {requests.map(({ id, sender }) => <li key={id} className="flex flex-wrap items-center justify-between gap-3 py-2 text-sm">
            <span>{sender?.full_name ?? "Partner"}</span>
            <div className="flex items-center gap-2"><ConnectAction code={id} action="accept" label="Accept" /><ConnectAction code={id} action="decline" label="Decline" /></div>
          </li>)}
        </ul>
      </div>}
      {partners.length ? <ul className="flex flex-wrap gap-2">
        {partners.map((partner) => <li key={partner.id}>
          <Link href={`/requests?partner=${partner.id}`} className="inline-block rounded-full border border-[var(--border)] px-4 py-2 text-sm hover:bg-[var(--brand-soft)]">
            {(partner.user_a_id === user.id ? partner.b : partner.a)?.full_name ?? "Partner"}
          </Link>
        </li>)}
      </ul> : <p className="text-sm text-[var(--muted)]">No connected partners yet.</p>}
    </section>
    <SeoPartnersWorkspace
      key={query.site ?? query.q}
      isAdmin={false}
      currentUserId={user.id}
      initialSearch={typeof query.q === "string" ? query.q.slice(0,160) : undefined}
      highlightId={typeof query.site === "string" ? query.site : undefined}
    />
    {isOwner && <details className="rounded-xl border border-[var(--border)] p-4">
      <summary className="cursor-pointer font-medium">Partner account access</summary>
      <TeamAdminPanel />
    </details>}
  </div>;
}
