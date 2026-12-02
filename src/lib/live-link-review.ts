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

export function linkCheckExplanation(
  error?: string | null,
  httpStatus?: number | null,
) {
  if (
    httpStatus === 401 ||
    httpStatus === 403 ||
    httpStatus === 429 ||
    error === "challenge_or_empty"
  )
    return "The site restricted automated access or returned a bot challenge.";
  const reasons: Record<string, string> = {
    timeout: "The site took too long to respond.",
    domain_busy: "Another check is already running on this domain.",
    insufficient_html:
      "The page returned very little text. It may render content with JavaScript.",
    unreadable: "The site did not return a readable HTML page.",
    body_too_large: "The page was too large to check.",
    too_many_redirects: "The site redirected too many times.",
    url_not_allowed: "The page address cannot be checked safely.",
    rate_limited: "This request was checked in the last minute.",
    request_changed: "The request changed during this check.",
    already_checking: "This request is already being checked.",
    missing_url: "A published URL, anchor, or target link is missing.",
    paused: "Checking is paused for this request.",
  };
  return (
    (error && reasons[error]) ||
    "The site did not return enough information to verify the link."
  );
}

export function liveLinkFinding(check: {
  result: string;
  match?: string;
  error?: string;
  httpStatus?: number;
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
        : linkCheckExplanation(error, check.httpStatus);
  return { finding: "unverifiable", explanation };
}
