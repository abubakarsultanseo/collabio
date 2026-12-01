import { requireUser } from "@/server/auth";
import { getProfile } from "@/server/profile";
import SeoPartnersWorkspace from "@/components/seo-partners-workspace";

export default async function PartnersPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; site?: string }>;
}) {
  const [user, query] = await Promise.all([requireUser(), searchParams]);
  const profile = await getProfile(user.id);
  return (
    <SeoPartnersWorkspace
      key={query.site ?? query.q}
      isAdmin={profile?.role === "admin"}
      currentUserId={user.id}
      initialSearch={
        typeof query.q === "string" ? query.q.slice(0, 160) : undefined
      }
      highlightId={typeof query.site === "string" ? query.site : undefined}
    />
  );
}
