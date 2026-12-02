export const shortcutStorage = "collabio:keyboard-shortcuts";
export const shortcutMedia = "(hover: hover) and (pointer: fine)";

export const shortcutHelp = [
  ["General", "Ctrl/⌘ K", "Open workspace search"],
  ["General", "/", "Focus the page search"],
  ["General", "?", "Show keyboard shortcuts"],
  ["General", "T", "Toggle the theme"],
  ["General", "Esc", "Close the active menu or dialog"],
  [
    "Navigation",
    "G H / R / P / N / A / S",
    "Home, Requests, Partners, Notifications, AI Creator, Settings",
  ],
  ["Requests", "N", "Open New Request"],
  ["Requests", "J / K", "Move down or up a row"],
  ["Requests", "Enter / O", "Open the selected request"],
  ["Requests", "C", "Copy the selected request"],
  ["Requests", "1 / 2 / 3", "Change status when undo is available"],
  ["Requests", "Ctrl/⌘ Enter", "Submit New Request"],
] as const;

export function shortcutKey(
  event: Pick<
    KeyboardEvent,
    | "key"
    | "ctrlKey"
    | "metaKey"
    | "altKey"
    | "shiftKey"
    | "defaultPrevented"
    | "isComposing"
    | "repeat"
  >,
  editing: boolean,
  modal: boolean,
) {
  if (
    event.defaultPrevented ||
    event.isComposing ||
    event.repeat ||
    event.altKey
  )
    return "";
  const key = event.key.toLowerCase();
  if ((event.ctrlKey || event.metaKey) && !event.shiftKey) {
    if (key === "k" && !modal) return "search";
    if (key === "enter" && modal) return "submit";
    return "";
  }
  if (
    editing ||
    modal ||
    event.ctrlKey ||
    event.metaKey ||
    (event.shiftKey && key !== "?")
  )
    return "";
  return key;
}

export const navigationKeys: Record<string, string> = {
  h: "/dashboard",
  r: "/requests",
  p: "/partners",
  n: "/notifications",
  a: "/ai-request-creator",
  s: "/settings",
};

export function sequenceDestination(
  firstAt: number,
  now: number,
  next: string,
  admin: boolean,
) {
  if (!firstAt || now - firstAt > 1500 || (next === "a" && !admin))
    return undefined;
  return next === "s" && !admin ? "/profile" : navigationKeys[next];
}
