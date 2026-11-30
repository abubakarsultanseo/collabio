export type LinkHealth = {
  request_id: string;
  link_status: string;
  last_checked_at: string | null;
  next_check_at: string;
  consecutive_not_found: number;
  first_not_found_at: string | null;
  counted_not_found_at: string | null;
  first_verified_at: string | null;
  last_verified_at: string | null;
  removed_at: string | null;
  removal_alerted_at: string | null;
  last_reminder_at: string | null;
  rel_value: string | null;
  final_url: string | null;
  noindex: boolean;
  canonical_url: string | null;
  ignore_link_check: boolean;
  auto_detected_live: boolean;
  previous_status_before_auto: string | null;
  failures: number;
};

export const linkLabels: Record<string, string> = {
  never_checked: "Not checked yet",
  verified: "Verified",
  verified_anchor_changed: "Anchor changed",
  verified_nofollow: "Verified · rel warning",
  not_found: "Not found · rechecking",
  page_gone: "Page gone",
  redirected: "Redirected",
  unverifiable: "Could not check",
  skipped: "Skipped",
};

export function linkLabel(health?: LinkHealth | null) {
  if (!health) return linkLabels.never_checked;
  if (health.ignore_link_check) return "Check paused";
  if (health.removed_at) return "Removed";
  return linkLabels[health.link_status] ?? linkLabels.never_checked;
}

export const defaultLinkSettings = {
  alerts: false,
  pendingMinutes: 30,
  freshHours: 3,
  oldHours: 24,
  confirmations: 2,
  gapHours: 2,
  reminderDays: 3,
};
