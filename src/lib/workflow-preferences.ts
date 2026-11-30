export const defaults = {
  timezone: "Asia/Karachi",
  hide_last_seen: false,
  chat_sound: false,
  browser_notifications: false,
  digest_enabled: true,
  digest_hour: null as number | null,
  email_link_alerts: true,
  quiet_start: null as number | null,
  quiet_end: null as number | null,
};

export type WorkflowPreferences = typeof defaults;
