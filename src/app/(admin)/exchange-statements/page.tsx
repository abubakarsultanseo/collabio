import { ExchangeStatementWorkspace } from "@/components/requests/exchange-statement-workspace";
import { requireUser } from "@/server/auth";
import { getProfile } from "@/server/profile";

export default async function ExchangeStatementsPage() {
  const user = await requireUser();
  const profile = await getProfile(user.id);
  return (
    <section className="mx-auto max-w-5xl space-y-4">
      <h1 className="text-2xl font-semibold">Exchange statements</h1>
      <p className="text-sm text-[var(--muted)]">
        Monthly activity and the current running balance for a partner.
      </p>
      <ExchangeStatementWorkspace admin={profile?.role === "admin"} />
    </section>
  );
}
