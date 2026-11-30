import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { collabioUrl } from "@/lib/email-template";
import type { Database } from "@/server/workflow-access";

const digested = (value: string) =>
  createHash("sha256").update(value).digest("hex");

export const actionLabels: Record<string, string> = {
  accepted: "Accept",
  rejected: "Reject",
  live: "Mark Live",
  seen: "Mark Seen",
  reviewing: "Start Reviewing",
};

export async function issueEmailActions(
  db: Database,
  requestId: string,
  email: string,
) {
  const base = collabioUrl("/request-action");
  if (!base) return [];
  const [{ data: row }, { data: lifetime }] = await Promise.all([
    db
      .from("requests")
      .select("receiver_id,status_revision")
      .eq("id", requestId)
      .maybeSingle(),
    db
      .from("app_settings")
      .select("value")
      .eq("key", "email_action_days")
      .maybeSingle(),
  ]);
  if (!row) return [];
  const [{ data: recipient }, { data: actions }] = await Promise.all([
    db.from("profiles").select("email").eq("id", row.receiver_id).maybeSingle(),
    db.rpc("collabio_email_action_options", {
      p_request: requestId,
      p_recipient: row.receiver_id,
    }),
  ]);
  if (
    recipient?.email?.toLowerCase() !== email.toLowerCase() ||
    !Array.isArray(actions)
  )
    return [];
  const days =
    typeof lifetime?.value === "number"
      ? Math.min(30, Math.max(1, lifetime.value))
      : 7;
  const expiresAt = new Date(Date.now() + days * 86400000).toISOString();
  const items = (actions as string[])
    .filter((action) => action in actionLabels)
    .map((action) => {
      const token = randomBytes(32).toString("base64url");
      return {
        button: { label: actionLabels[action], href: `${base}#${token}` },
        row: {
          token_hash: digested(token),
          request_id: requestId,
          action,
          revision: row.status_revision,
          recipient_id: row.receiver_id,
          expires_at: expiresAt,
        },
      };
    });
  if (!items.length) return [];
  const { error } = await db
    .from("request_email_actions")
    .insert(items.map((item) => item.row));
  if (error) throw error;
  return items.map((item) => item.button);
}

export async function inspectEmailAction(db: Database, token: string) {
  const hash = digested(token);
  const { data: record } = await db
    .from("request_email_actions")
    .select(
      "token_hash,request_id,recipient_id,action,revision,expires_at,used_at",
    )
    .eq("token_hash", hash)
    .maybeSingle();
  if (
    !record ||
    !timingSafeEqual(Buffer.from(hash), Buffer.from(record.token_hash)) ||
    record.used_at ||
    Date.parse(record.expires_at) <= Date.now()
  )
    return null;
  const [{ data: row }, { data: options }] = await Promise.all([
    db
      .from("requests")
      .select(
        "id,partner_request_number,anchor_text,sender_id,status,status_revision,request_type,live_url,partnership_id",
      )
      .eq("id", record.request_id)
      .maybeSingle(),
    db.rpc("collabio_email_action_options", {
      p_request: record.request_id,
      p_recipient: record.recipient_id,
    }),
  ]);
  if (
    !row ||
    row.status_revision !== record.revision ||
    !Array.isArray(options) ||
    !options.includes(record.action)
  )
    return null;
  return {
    hash,
    row,
    action: record.action as string,
    recipient: record.recipient_id as string,
  };
}
