import { randomUUID } from "node:crypto";
import { Resend } from "resend";
import { emailFrom, requestEmail } from "@/lib/email-notifications";
import { defaultLinkSettings, type LinkHealth } from "@/lib/link-health";
import {
  checkLink,
  type DomainGate,
  type LinkResult,
} from "@/server/link-inspection";
import {
  linkSettingsInput,
  nextLinkState,
  type LinkRequest,
  type LinkSettings,
} from "@/server/link-state";
import type { Database } from "@/server/workflow-access";

type Claim = { item: LinkRequest; health: LinkHealth };
export async function linkSettings(db: Database) {
  const { data, error } = await db
    .from("app_settings")
    .select("value")
    .eq("key", "link_checker")
    .maybeSingle();
  if (error) throw error;
  const parsed = linkSettingsInput.safeParse(data?.value);
  return parsed.success ? parsed.data : defaultLinkSettings;
}

export function domainGate(db: Database): DomainGate {
  return async (host) => {
    const lease = randomUUID();
    const { data, error } = await db.rpc("collabio_claim_link_domain", {
      p_domain: host,
      p_lease: lease,
    });
    if (error) throw error;
    if (!data) return null;
    return async () => {
      await db
        .from("link_checker_domain_leases")
        .delete()
        .eq("domain", host)
        .eq("lease_id", lease);
    };
  };
}

export async function claimLinks(db: Database, count: number, id?: string) {
  const claimId = randomUUID();
  const { data, error } = await db.rpc("collabio_claim_link_checks", {
    p_claim: claimId,
    p_size: count,
    p_request: id ?? null,
  });
  if (error) throw error;
  return { claimId, claims: (data ?? []) as Claim[] };
}

const events: Record<string, string> = {
  link_auto_live: "Link detected live",
  link_removed: "Link removed",
  link_reminder: "Reminder: link still missing",
  link_recovered: "Link recovered",
};

export async function runLink(
  db: Database,
  claim: Claim,
  claimId: string,
  settings: LinkSettings,
  action:
    | "check"
    | "verify"
    | "pause"
    | "resume"
    | "confirm_removed"
    | "undo" = "check",
  actor?: string,
) {
  const { item, health } = claim;
  const page =
    item.live_url ??
    (item.request_type === "guest_post" ? null : item.placement_page_url);
  const canCheck =
    !!page &&
    !!item.anchor_text &&
    !!item.target_link &&
    !health.ignore_link_check;
  const checking = action === "check" || action === "verify";
  let check: LinkResult = {
    result: "skipped",
    error: health.ignore_link_check ? "paused" : "missing_url",
  };
  if (action === "check" && canCheck)
    check = await checkLink(
      page,
      item.anchor_text!,
      item.target_link!,
      domainGate(db),
    );
  if (action === "verify")
    check = {
      result: "verified",
      error: "verified_manually",
      finalUrl: page ?? undefined,
    };
  const { state, auto, event } = checking
    ? nextLinkState(item, health, check, settings, Date.now())
    : { state: { ...health }, auto: false, event: null };
  let sendEvent = event;
  if (action === "pause" || action === "resume") {
    state.ignore_link_check = action === "pause";
    state.next_check_at = new Date().toISOString();
  }
  if (action === "undo") {
    // Keep an undo from being automatically repeated for the same URL.
    state.ignore_link_check = true;
    state.next_check_at = new Date().toISOString();
  }
  if (
    action === "confirm_removed" &&
    item.status === "live" &&
    state.consecutive_not_found > 0 &&
    !state.removal_alerted_at &&
    ["not_found", "page_gone"].includes(state.link_status)
  ) {
    state.removed_at ??= new Date().toISOString();
    state.last_checked_at = new Date().toISOString();
    sendEvent = "link_removed";
  }
  const shouldAuto = action === "check" && auto;
  if (shouldAuto) sendEvent = "link_auto_live";
  const title = sendEvent ? events[sendEvent] : null;
  const reason =
    check.result === "page_gone" || state.link_status === "page_gone"
      ? "The placement page no longer exists. Please restore the placement."
      : "The requested link is missing on the placement page. Please restore it.";
  const message =
    sendEvent === "link_removed" || sendEvent === "link_reminder"
      ? reason
      : sendEvent === "link_recovered"
        ? "The requested link is back on the placement page."
        : "Collabio found the requested link and marked it Live.";
  const { data, error } = await db.rpc("collabio_finish_link_check", {
    p_request: item.id,
    p_claim: claimId,
    p_revision: item.updated_at,
    p_health: state,
    p_check: checking
      ? { ...check, trigger: actor ? "manual" : "scheduled" }
      : null,
    p_event: sendEvent,
    p_title: title,
    p_message: `${message}\nRequest #${item.request_code} · ${item.anchor_text ?? ""}\n${page ?? ""}`,
    p_actor: actor ?? null,
    p_auto: shouldAuto,
    p_undo: action === "undo",
  });
  if (error) throw error;
  return { saved: !!data, health: state, check };
}

export async function deliverLinkEmails(db: Database) {
  if (!process.env.RESEND_API_KEY) return;
  const resend = new Resend(process.env.RESEND_API_KEY);
  const { data, error } = await db.rpc("collabio_claim_link_emails", {
    p_size: 15,
  });
  if (error) throw error;
  await Promise.allSettled(
    (data ?? []).map(
      async (row: {
        id: string;
        recipient_id: string;
        request_id: string;
        title: string;
        message: string;
        event_type: string;
      }) => {
        const [{ data: person, error: lookupError }, preferences] =
          await Promise.all([
            db
              .from("profiles")
              .select("email,full_name,account_status,deleted_at")
              .eq("id", row.recipient_id)
              .maybeSingle(),
            db
              .from("collabio_user_preferences")
              .select("email_link_alerts")
              .eq("user_id", row.recipient_id)
              .maybeSingle(),
          ]);
        if (preferences.error) throw preferences.error;
        if (lookupError) throw lookupError;
        if (
          person?.email &&
          person.account_status === "active" &&
          !person.deleted_at &&
          preferences.data?.email_link_alerts !== false
        ) {
          const message = await requestEmail(db, {
            recipient: person.full_name,
            requestId: row.request_id,
            subject: row.title,
            message: row.message,
            template: row.event_type,
            actor: "Link checker",
          });
          const outcome = await resend.emails.send(
            { ...message, from: emailFrom(), to: person.email },
            { idempotencyKey: `link-checker/${row.id}` },
          );
          if (outcome.error) throw outcome.error;
        }
        await db
          .from("link_checker_email_outbox")
          .update({ sent_at: new Date().toISOString() })
          .eq("id", row.id);
      },
    ),
  );
}
