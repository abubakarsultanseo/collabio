export const pushEvents = [
  "new_request",
  "status_change",
  "chat_message",
] as const;
export const defaultPushPreferences = {
  new_request: true,
  status_change: true,
  chat_message: true,
  quiet_start: "",
  quiet_end: "",
};
export type PushPreferences = typeof defaultPushPreferences;

export function quietNow(start: string, end: string, time: string) {
  if (!start || !end || start === end) return false;
  return start < end
    ? time >= start && time < end
    : time >= start || time < end;
}
