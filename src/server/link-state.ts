import { z } from "zod";
import { defaultLinkSettings, type LinkHealth } from "@/lib/link-health";
import type { LinkResult } from "@/server/link-inspection";

export const linkSettingsInput = z.object({
  alerts: z.boolean(),
  pendingMinutes: z.number().int().min(15).max(1440),
  freshHours: z.number().int().min(1).max(168),
  oldHours: z.number().int().min(1).max(168),
  confirmations: z.number().int().min(2).max(10),
  gapHours: z.number().int().min(1).max(168),
  reminderDays: z.number().int().min(1).max(30),
});
export type LinkSettings = typeof defaultLinkSettings;
export type LinkRequest = {
  id: string;
  status: string;
  updated_at: string;
  request_type: string;
  placement_page_url: string;
  live_url: string | null;
  anchor_text: string | null;
  target_link: string | null;
  live_at: string | null;
  request_code: number;
};
const hour = 3600000;
const day = 24 * hour;

export function nextLinkState(
  item: LinkRequest,
  prior: LinkHealth,
  check: LinkResult,
  settings: LinkSettings,
  time: number,
) {
  const now = new Date(time).toISOString();
  const live = item.status === "live";
  const age = item.live_at ? time - Date.parse(item.live_at) : 0;
  let wait = live
    ? (age < 7 * day ? settings.freshHours : settings.oldHours) * hour
    : settings.pendingMinutes * 60000;
  const state = {
    ...prior,
    link_status: check.result as string,
    last_checked_at: now,
    rel_value: check.rel ?? null,
    final_url: check.finalUrl ?? null,
    noindex: check.noindex ?? false,
    canonical_url: check.canonicalUrl ?? null,
  };
  let event: string | null = null;
  let auto = false;
  const result =
    check.result === "redirected" && check.match === "not_found"
      ? "unverifiable"
      : (check.match ?? check.result);
  if (result.startsWith("verified")) {
    state.first_verified_at ??= now;
    state.last_verified_at = now;
    state.consecutive_not_found = 0;
    state.first_not_found_at = null;
    state.counted_not_found_at = null;
    state.removed_at = null;
    state.last_reminder_at = null;
    state.failures = 0;
    if (prior.removal_alerted_at && settings.alerts) event = "link_recovered";
    state.removal_alerted_at = null;
    auto =
      settings.alerts &&
      ["accepted", "in_progress", "shared", "waiting_for_partner"].includes(
        item.status,
      );
    if (auto) wait = settings.freshHours * hour;
  } else if (result === "not_found" || result === "page_gone") {
    state.failures = 0;
    const gap = settings.gapHours * hour;
    if (
      !prior.counted_not_found_at ||
      time - Date.parse(prior.counted_not_found_at) >= gap
    ) {
      state.consecutive_not_found++;
      state.first_not_found_at ??= now;
      state.counted_not_found_at = now;
    }
    if (live && state.consecutive_not_found >= settings.confirmations) {
      state.removed_at ??= now;
      if (settings.alerts && !prior.removal_alerted_at) event = "link_removed";
      else if (
        settings.alerts &&
        prior.removal_alerted_at &&
        !prior.last_reminder_at &&
        time - Date.parse(prior.removal_alerted_at) >=
          settings.reminderDays * day
      )
        event = "link_reminder";
    } else if (live) {
      wait = Math.max(
        60000,
        Date.parse(state.counted_not_found_at!) + gap - time,
      );
    }
  } else if (result !== "skipped") {
    state.failures++;
    wait = Math.min(
      7 * day,
      Math.max(wait, hour) * 2 ** Math.min(5, state.failures),
    );
  }
  state.next_check_at = new Date(time + wait).toISOString();
  return { state, event, auto };
}
