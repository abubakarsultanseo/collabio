import { Resend } from "resend";
import { collabioUrl, renderCollabioEmail } from "@/lib/email-template";
import { emailFrom } from "@/lib/email-notifications";
import {
  automationDefaults,
  automationInput,
} from "@/lib/workspace-automation";
import {
  exchangeStatement,
  statementPdf,
  statementRows,
  statementBalanceLabel,
} from "@/server/exchange-statement";
import { type Database } from "@/server/workflow-access";

export async function automationConfig(db: Database) {
  const { data, error } = await db
    .from("app_settings")
    .select("value")
    .eq("key", "workspace_automation")
    .maybeSingle();
  if (error) throw error;
  return automationInput.safeParse(data?.value).data ?? automationDefaults;
}

type Delivery = {
  key: string;
  kind: "stale_warning" | "monthly_statement";
  request_id: string | null;
  partnership_id: string;
  recipient_id: string;
  admin_id: string;
  month: string | null;
  zone: string | null;
  created_at: string;
  touched_at: string;
  attempts: number;
  payload: {
    lead?: number;
    rows?: (string | number)[][];
    name?: string;
    generatedAt?: string;
  } | null;
};

async function deliver(db: Database, resend: Resend, job: Delivery) {
  const [config, recipient, admin, workspace] = await Promise.all([
    automationConfig(db),
    db
      .from("profiles")
      .select("id,email,full_name")
      .eq("id", job.recipient_id)
      .eq("account_status", "active")
      .is("deleted_at", null)
      .maybeSingle(),
    db
      .from("profiles")
      .select("id")
      .eq("id", job.admin_id)
      .eq("role", "admin")
      .eq("account_status", "active")
      .is("deleted_at", null)
      .maybeSingle(),
    db
      .from("listed_partnerships")
      .select("id")
      .eq("id", job.partnership_id)
      .maybeSingle(),
  ]);
  if (recipient.error || workspace.error || admin.error)
    throw new Error("delivery_lookup_failed");
  if (!workspace.data || !admin.data || !recipient.data?.email)
    return "skipped" as const;

  const email = recipient.data.email;
  const name = recipient.data.full_name;
  const options = { idempotencyKey: "collabio/automation/" + job.key };
  if (job.kind === "stale_warning" && config.staleEnabled && job.request_id) {
    const result = await db
      .rpc("collabio_stale_candidates", {
        p_days: config.staleDays,
        p_lead: config.warningLead,
      })
      .eq("request_id", job.request_id)
      .maybeSingle();
    if (result.error) throw result.error;
    if (!result.data) return "skipped" as const;
    const title = "Collabio request awaiting a response";
    const sent = await resend.emails.send(
      {
        from: emailFrom(),
        to: email,
        subject: title,
        ...renderCollabioEmail({
          title,
          recipient: name,
          message:
            "Please review this request. It may close automatically after the warning period.",
          href: collabioUrl(
            "/requests?" +
              new URLSearchParams({
                partner: job.partnership_id,
                view: "received",
                request: job.request_id ?? "",
              }),
          ),
        }),
      },
      options,
    );
    if (sent.error) throw sent.error;
    return "sent" as const;
  }
  if (
    job.kind !== "monthly_statement" ||
    !config.statementsEnabled ||
    !job.month ||
    !job.zone
  )
    return "skipped" as const;
  const override = await db
    .from("statement_automation_overrides")
    .select("enabled")
    .eq("partnership_id", job.partnership_id)
    .maybeSingle();
  if (override.error) throw override.error;
  if (override.data?.enabled === false) return "skipped" as const;

  let report = job.payload;
  if (!report?.rows) {
    const generated = await exchangeStatement(
      db,
      job.partnership_id,
      job.month,
      job.zone,
    );
    if (!generated) return "skipped" as const;
    report = {
      name: generated.name,
      generatedAt: new Date().toISOString(),
      rows: statementRows(generated),
    };
    const saved = await db
      .from("automation_deliveries")
      .update({ payload: report })
      .eq("key", job.key)
      .eq("touched_at", job.touched_at);
    if (saved.error) throw saved.error;
  }
  const title = "Collabio exchange statement | " + job.month;
  const sent = await resend.emails.send(
    {
      from: emailFrom(),
      to: email,
      subject: title,
      ...renderCollabioEmail({
        title,
        recipient: name,
        message: "Your exchange statement is attached.",
      }),
      attachments: [
        {
          filename: "Collabio-" + job.month + ".pdf",
          content: statementPdf(title, [
            report.name ?? "",
            statementBalanceLabel(report.generatedAt ?? job.created_at),
            ...(report.rows ?? []).map((row) => row.join("  |  ")),
          ]).toString("base64"),
        },
      ],
    },
    options,
  );
  if (sent.error) throw sent.error;
  return "sent" as const;
}

export async function runWorkspaceAutomation(db: Database) {
  if (!process.env.RESEND_API_KEY) return { enabled: false };
  const config = await automationConfig(db);
  if (!config.staleEnabled && !config.statementsEnabled)
    return { enabled: false };
  const tick = await db.rpc("collabio_automation_tick");
  if (tick.error) throw tick.error;
  const jobs = await db.rpc("collabio_claim_automation_deliveries");
  if (jobs.error) throw jobs.error;
  const mail = new Resend(process.env.RESEND_API_KEY);
  const counts = { sent: 0, skipped: 0, failed: 0 };
  await Promise.all(
    ((jobs.data ?? []) as Delivery[]).map(async (job) => {
      const state = await deliver(db, mail, job).catch(() => "failed" as const);
      counts[state]++;
      const result = await db
        .from("automation_deliveries")
        .update({
          state: state === "failed" && job.attempts < 5 ? "queued" : state,
          ...(state === "sent" && { sent_at: new Date().toISOString() }),
        })
        .eq("key", job.key)
        .eq("touched_at", job.touched_at);
      if (result.error) throw result.error;
    }),
  );
  const summaries = await db.rpc("collabio_summarize_automation_statements");
  if (summaries.error) throw summaries.error;
  return {
    enabled: true,
    scheduled: tick.data,
    delivered: counts,
    summaries: summaries.data,
  };
}
