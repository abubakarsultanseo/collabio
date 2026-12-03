export function returnPath(value: string | null | undefined) {
  if (
    typeof value !== "string" ||
    !value ||
    !value.startsWith("/") ||
    value.startsWith("//") ||
    /[\\\r\n]/.test(value)
  )
    return "/dashboard";
  const url = new URL(value, "https://collabio.invalid");
  if (
    !/^\/(connect\/[\da-f-]{36}|share\/[a-z0-9_-]{43})$/i.test(url.pathname) &&
    ![
      "/dashboard",
      "/requests",
      "/profile",
      "/requests/inbox",
      "/requests/sent",
      "/pending-overdue",
      "/messages",
      "/notifications",
    ].includes(url.pathname)
  )
    return "/dashboard";
  return url.pathname + url.search;
}
