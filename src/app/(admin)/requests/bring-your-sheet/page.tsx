import { redirect } from "next/navigation";
import { requireUser } from "@/server/auth";
import { getProfile } from "@/server/profile";
import { PartnerImport } from "@/components/requests/partner-import";

export default async function BringYourSheetPage() {
  const user = await requireUser();
  const profile = await getProfile(user.id);
  if (profile?.role === "admin") redirect("/requests/import");
  return (
    <section className="mx-auto max-w-3xl space-y-4">
      <h1 className="text-2xl font-bold">Bring your old sheet</h1>
      <p className="text-sm text-[var(--muted)]">
        Preview historical rows for one of your partner workspaces.
      </p>
      <PartnerImport />
    </section>
  );
}
