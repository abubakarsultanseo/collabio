export const production = "https://collabio.online";

export function baseUrl(value) {
  const url = new URL(value.trim() || production);
  const local = ["localhost", "127.0.0.1"].includes(url.hostname);
  if (
    (url.protocol !== "https:" && !(local && url.protocol === "http:")) ||
    url.username ||
    url.password ||
    url.pathname !== "/" ||
    url.search ||
    url.hash
  ) {
    throw new Error("Enter the Collabio site address without a path.");
  }
  return url.origin;
}

export async function api(config, path, method = "GET", body) {
  if (!config.token)
    throw new Error("Paste a device token in extension Options.");
  const headers = { Authorization: "Bearer " + config.token };
  if (body) headers["Content-Type"] = "application/json";
  const response = await fetch(baseUrl(config.base || production) + path, {
    method,
    headers,
    credentials: "omit",
    redirect: "error",
    cache: "no-store",
    signal: AbortSignal.timeout(65000),
    ...(body && { body: JSON.stringify(body) }),
  });
  if (response.status === 401)
    throw new Error(
      "Device token invalid or revoked. Generate a fresh token in Collabio.",
    );
  const data = await response.json();
  if (!response.ok)
    throw new Error(data.error || "Collabio could not complete this action.");
  return data;
}
