export const requestStatuses = [
  "new_request",
  "seen",
  "reviewing",
  "accepted",
  "rejected",
  "in_progress",
  "live",
  "shared",
  "hold",
  "waiting_for_partner",
  "removed",
  "cancelled",
  "overdue",
] as const;

export const requestViews = [
  { value: "all", label: "All Requests" },
  { value: "pending", label: "Pending" },
  { value: "live", label: "Live" },
  { value: "cancelled", label: "Cancelled" },
] as const;

export type RequestView = (typeof requestViews)[number]["value"];

export function matchesRequestView(status: string, view: RequestView) {
  if (view === "cancelled") return status === "cancelled";
  if (view === "live") return status === "live";
  return status !== "cancelled" && (view !== "pending" || status !== "live");
}

export type RequestStatus = (typeof requestStatuses)[number];

const reversibleStatuses: readonly string[] = [
  "new_request",
  "reviewing",
  "in_progress",
  "hold",
  "waiting_for_partner",
];

export function canUndoStatus(previous: string, next: string) {
  return (
    previous !== next &&
    reversibleStatuses.includes(previous) &&
    reversibleStatuses.includes(next)
  );
}

export function statusShortcuts(status: string) {
  return requestStatuses
    .filter((next) => canUndoStatus(status, next))
    .slice(0, 3);
}
