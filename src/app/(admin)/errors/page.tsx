import { requireAdmin } from "@/server/auth";
import { createAdminClient } from "@/lib/supabase/admin";

export default async function ErrorsPage() {
  await requireAdmin();
  const { data, error } = await createAdminClient()
    .from("error_events")
    .select("*")
    .order("last_seen_at", { ascending: false })
    .limit(100);
  return (
    <section className="mx-auto max-w-5xl space-y-4">
      <h1 className="text-2xl font-semibold">Error alerts</h1>
      <section
        className="os-card divide-y divide-[var(--border)] p-4"
        aria-label="Recent errors"
      >
        {error ? (
          <p role="alert">Could not load errors.</p>
        ) : !data?.length ? (
          <p>No errors recorded.</p>
        ) : (
          data.map((event) => (
            <article
              key={`${event.fingerprint}-${event.error_day}`}
              className="py-2"
            >
              <h2 className="font-semibold">
                {event.route} · {event.message}
              </h2>
              <p className="text-sm text-[var(--muted)]">
                Last seen{" "}
                {new Date(event.last_seen_at).toLocaleString("en-PK", {
                  timeZone: "Asia/Karachi",
                })}{" "}
                · {event.count} occurrences
              </p>
            </article>
          ))
        )}
      </section>
    </section>
  );
}
