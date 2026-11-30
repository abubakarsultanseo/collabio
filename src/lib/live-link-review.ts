export type LiveLinkFinding = "verified" | "missing" | "unverifiable";

export type LiveLinkReviewRow = {
  id: string;
  number: number;
  label: string;
  finding: LiveLinkFinding;
  explanation?: string;
};

export type LiveLinkReviewBatch = {
  rows: LiveLinkReviewRow[];
  next: string | null;
  total?: number;
};

export function liveLinkFinding(check: {
  result: string;
  match?: string;
  error?: string;
}): Pick<LiveLinkReviewRow, "finding" | "explanation"> {
  const { result, match, error } = check;
  const observed = result === "redirected" ? match : result;
  if (observed === "verified" || observed === "verified_nofollow") {
    return {
      finding: "verified",
      explanation:
        observed === "verified_nofollow"
          ? "Link found with a rel warning."
          : undefined,
    };
  }
  if (observed === "page_gone") {
    return {
      finding: "missing",
      explanation: "The placement page returned 404 or 410.",
    };
  }
  if (result === "not_found") {
    return {
      finding: "missing",
      explanation: "The link was not found on the placement page.",
    };
  }
  const explanation =
    observed === "verified_anchor_changed"
      ? "The target link was found with different anchor text."
      : result === "redirected"
        ? "The page redirected and the link could not be confirmed."
        : error === "paused"
          ? "Checking is paused for this request."
          : error === "missing_url"
            ? "A published URL, anchor, or target link is missing."
            : error === "timeout"
              ? "The website took too long to respond."
              : error === "domain_busy"
                ? "A check is already running on this website."
                : error === "rate_limited"
                  ? "This request was checked in the last minute."
                  : error === "request_changed"
                    ? "The request changed during this check."
                    : error === "already_checking"
                      ? "This request is already being checked."
                      : "The website or check was unavailable.";
  return { finding: "unverifiable", explanation };
}
