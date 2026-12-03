import { randomUUID } from "node:crypto";
import { gzipSync } from "node:zlib";
import { Resend } from "resend";
import { collabioUrl, renderCollabioEmail } from "@/lib/email-template";
import { emailFrom } from "@/lib/email-notifications";
import { chatBucket } from "@/server/chat-files";
import { errorCode, type Database } from "@/server/workflow-access";

export const backupBucket = "workflow-backups";

async function email(
  db: Database,
  to: string,
  title: string,
  message: ReturnType<typeof renderCollabioEmail>,
  key: string,
) {
  if (!process.env.RESEND_API_KEY) return false;
  const api = new Resend(process.env.RESEND_API_KEY);
  const sent = await api.emails.send(
    { from: emailFrom(), to, subject: title, ...message },
    { idempotencyKey: key },
  );
  if (sent.error) throw sent.error;
  void db;
  return true;
}

export async function runDigests(db: Database) {
  if (!process.env.RESEND_API_KEY) return { sent: 0, empty: 0, failed: 0 };
  const { data, error } = await db.rpc("collabio_claim_digests", {
    p_limit: 35,
  });
  if (error) throw error;
  const pending = (data ?? []) as {
    user_id: string;
    local_date: string;
    timezone: string;
    email: string;
    full_name: string;
  }[];
  const counts = { sent: 0, empty: 0, failed: 0 };
  await Promise.all(
    Array.from({ length: Math.min(pending.length, 5) }, async () => {
      for (let row = pending.shift(); row; row = pending.shift()) {
        try {
          const summary = await db.rpc("collabio_digest_summary", {
            p_user: row.user_id,
            p_day: row.local_date,
            p_timezone: row.timezone,
          });
          if (summary.error) throw summary.error;
          const totals = summary.data as {
            waiting: number;
            overdue: number;
            live: number;
            unread: number;
            partner?: string | null;
          };
          const fields: [string, string][] = [
            ["Waiting for you", String(totals.waiting)],
            ["Overdue", String(totals.overdue)],
            ["Recently went live", String(totals.live)],
            ["Unread chat", String(totals.unread)],
          ].filter((item) => Number(item[1])) as [string, string][];
          const href = totals.waiting
            ? `/requests?view=received&statusGroup=pending${totals.partner ? `&partner=${totals.partner}` : ""}`
            : totals.overdue
              ? "/pending-overdue"
              : totals.unread
                ? "/messages"
                : "/requests?statusGroup=live";
          const sent =
            fields.length &&
            (await email(
              db,
              row.email,
              "Your Collabio daily digest",
              renderCollabioEmail({
                recipient: row.full_name,
                title: "Your Collabio daily digest",
                message: "Here is your workspace summary.",
                fields,
                href: collabioUrl(href),
              }),
              `collabio/digest/${row.user_id}/${row.local_date}`,
            ));
          const state = sent ? "sent" : "empty";
          const write = await db
            .from("workflow_digest_runs")
            .update({ state })
            .eq("user_id", row.user_id)
            .eq("local_date", row.local_date);
          if (write.error) throw write.error;
          counts[state]++;
        } catch (error) {
          counts.failed++;
          console.error("Digest delivery failed", errorCode(error));
        }
      }
    }),
  );
  return counts;
}

const exported = [
  [
    "profiles",
    "id,full_name,email,company,role,account_status,created_at,updated_at",
  ],
  ["partnerships", "*"],
  ["requests", "*"],
  ["deals", "*"],
  ["deal_quota_history", "*"],
  ["request_notes", "*"],
  [
    "request_comments",
    "id,request_id,author_id,body,created_at,edited_at,deleted_at",
  ],
  [
    "direct_chat_messages",
    "id,admin_id,partner_id,author_id,body,created_at,edited_at,deleted_at",
  ],
] as const;

async function adminEmails(db: Database) {
  const { data, error } = await db
    .from("profiles")
    .select("id,email")
    .eq("role", "admin")
    .eq("account_status", "active")
    .is("deleted_at", null);
  if (error) throw error;
  return (data ?? []).filter((item) => item.email);
}

export async function runBackup(db: Database, key: string) {
  const claim = await db.rpc("collabio_claim_backup", { p_key: key });
  if (claim.error) throw claim.error;
  if (!claim.data) return null;
  const tables: Record<string, unknown[]> = {};
  let bytes = 0;
  for (const [name, columns] of exported) {
    const rows: unknown[] = [];
    for (let offset = 0; ; offset += 500) {
      const { data, error } = await db
        .from("collabio_legacy_backup_" + name)
        .select(columns)
        .order("id")
        .range(offset, offset + 499);
      if (error) throw error;
      bytes += Buffer.byteLength(JSON.stringify(data ?? []));
      if (bytes > 90 * 1024 * 1024) throw new Error("backup_size_limit");
      rows.push(...(data ?? []));
      if (!data || data.length < 500) break;
    }
    tables[name] = rows;
  }
  const id = randomUUID();
  const stamp = new Date().toISOString();
  const archive = gzipSync(
    Buffer.from(JSON.stringify({ version: 1, created_at: stamp, tables })),
  );
  if (archive.length > 30 * 1024 * 1024) throw new Error("backup_size_limit");
  const storage = db.storage.from(backupBucket);
  const path = `collabio-${stamp.slice(0, 10)}-${id}.json.gz`;
  const { error: uploadError } = await storage.upload(path, archive, {
    contentType: "application/gzip",
    upsert: false,
  });
  if (uploadError) throw uploadError;
  const { error: metadataError } = await db
    .from("workflow_backups")
    .insert({ id, storage_path: path, size_bytes: archive.length });
  if (metadataError) {
    await storage.remove([path]);
    throw metadataError;
  }
  const complete = await db
    .from("workflow_backup_runs")
    .update({ completed_at: stamp })
    .eq("run_key", key);
  if (complete.error) throw complete.error;
  if (process.env.RESEND_API_KEY) {
    try {
      const [link, admins] = await Promise.all([
        storage.createSignedUrl(path, 1800, { download: path }),
        adminEmails(db),
      ]);
      if (link.error) throw link.error;
      await Promise.all(
        admins.map((person) =>
          email(
            db,
            person.email,
            "Collabio backup ready",
            renderCollabioEmail({
              title: "Collabio backup ready",
              message:
                "The download link expires in 30 minutes. You can generate a new link from Backups.",
              href: link.data.signedUrl,
              action: "Download backup",
            }),
            `collabio/backup/${id}/${person.id}`,
          ),
        ),
      );
      await db
        .from("workflow_backups")
        .update({ emailed_at: new Date().toISOString() })
        .eq("id", id);
    } catch (error) {
      console.error("Backup email failed", errorCode(error));
    }
  }
  const { data: preference } = await db
    .from("app_settings")
    .select("value")
    .eq("key", "backup_retention")
    .maybeSingle();
  const retention =
    typeof preference?.value === "number"
      ? Math.max(1, Math.min(12, preference.value))
      : 8;
  const { data: old } = await db
    .from("workflow_backups")
    .select("id,storage_path")
    .order("created_at", { ascending: false })
    .range(retention, retention + 99);
  if (old?.length) {
    const removed = await storage.remove(old.map((row) => row.storage_path));
    if (!removed.error)
      await db
        .from("workflow_backups")
        .delete()
        .in(
          "id",
          old.map((row) => row.id),
        );
  }
  return id;
}

export async function maintainWorkflow(db: Database) {
  const now = new Date().toISOString();
  const { data: stale } = await db
    .from("collabio_chat_uploads")
    .select("id,storage_path")
    .is("message_id", null)
    .lt("expires_at", new Date(Date.now() - 2 * 3600000).toISOString())
    .limit(50);
  if (stale?.length) {
    const deleted = await db.storage
      .from(chatBucket)
      .remove(stale.map((row) => row.storage_path));
    if (!deleted.error)
      await db
        .from("collabio_chat_uploads")
        .delete()
        .in(
          "id",
          stale.map((row) => row.id),
        );
  }
  await Promise.all([
    db
      .from("link_checker_batches")
      .delete()
      .lt("created_at", new Date(Date.now() - 14 * 86400000).toISOString()),
    db.from("link_checker_domain_leases").delete().lt("expires_at", now),
    db.from("request_email_actions").delete().lt("expires_at", now),
    db
      .from("workflow_rate_windows")
      .delete()
      .lt("expires_at", new Date(Date.now() - 86400000).toISOString()),
    db
      .from("link_checker_runs")
      .delete()
      .lt("started_at", new Date(Date.now() - 30 * 86400000).toISOString()),
    db
      .from("link_checker_email_outbox")
      .delete()
      .lt("sent_at", new Date(Date.now() - 30 * 86400000).toISOString()),
  ]);
  if (!process.env.RESEND_API_KEY) return;
  const [errors, admins] = await Promise.all([
    db
      .from("error_events")
      .select("*")
      .is("alerted_at", null)
      .order("last_seen_at", { ascending: false })
      .limit(20),
    adminEmails(db),
  ]);
  if (errors.error) throw errors.error;
  await Promise.allSettled(
    (errors.data ?? []).map(async (event) => {
      await Promise.all(
        admins.map((person) =>
          email(
            db,
            person.email,
            "Collabio error alert",
            renderCollabioEmail({
              title: "Collabio error alert",
              message: "A new workspace error was recorded.",
              fields: [
                ["Route", event.route],
                ["Type", event.message],
                ["Occurrences", String(event.count)],
              ],
              href: collabioUrl("/errors"),
            }),
            `collabio/error/${event.fingerprint}/${event.error_day}/${person.id}`,
          ),
        ),
      );
      await db
        .from("error_events")
        .update({ alerted_at: now })
        .eq("fingerprint", event.fingerprint)
        .eq("error_day", event.error_day);
    }),
  );
}
