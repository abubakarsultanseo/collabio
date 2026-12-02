import { requireAdmin } from "@/server/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { BackupAction } from "@/components/app/backup-actions";

export default async function BackupsPage() {
  await requireAdmin();
  const { data, error } = await createAdminClient()
    .from("workflow_backups")
    .select("id,created_at,size_bytes,emailed_at")
    .order("created_at", { ascending: false })
    .limit(30);
  return (
    <section className="mx-auto max-w-3xl space-y-4">
      <div className="flex flex-wrap justify-between gap-3">
        <h1 className="text-2xl font-bold">Backups</h1>
        <BackupAction />
      </div>
      <p className="text-sm text-[var(--muted)]">
        Private compressed JSON exports include requests, exchanges, and chat
        text in new backups. Storage files such as chat attachments, Supabase
        login data, and secrets are outside this export.
      </p>
      <ul className="os-card divide-y divide-[var(--border)] p-4">
        {error ? (
          <li role="alert">Could not load backups.</li>
        ) : !data?.length ? (
          <li>No backups yet.</li>
        ) : (
          data.map((row) => (
            <li
              key={row.id}
              className="flex items-center justify-between gap-2 py-2"
            >
              <span>
                {new Date(row.created_at).toLocaleString("en-PK", {
                  timeZone: "Asia/Karachi",
                })}{" "}
                · {Math.ceil(row.size_bytes / 1024)} KB
              </span>
              <BackupAction id={row.id} />
            </li>
          ))
        )}
      </ul>
    </section>
  );
}
