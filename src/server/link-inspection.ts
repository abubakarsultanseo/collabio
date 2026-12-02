import { lookup } from "node:dns/promises";
import { request as httpRequest, type IncomingMessage } from "node:http";
import { request as httpsRequest } from "node:https";
import { BlockList, isIP } from "node:net";
import { createBrotliDecompress, createGunzip, createInflate } from "node:zlib";
import { DomUtils, parseDocument } from "htmlparser2";

export type ResultName =
  | "verified"
  | "verified_anchor_changed"
  | "verified_nofollow"
  | "not_found"
  | "page_gone"
  | "redirected"
  | "unverifiable"
  | "skipped";
export type LinkResult = {
  result: ResultName;
  match?:
    "verified" | "verified_anchor_changed" | "verified_nofollow" | "not_found";
  httpStatus?: number;
  finalUrl?: string;
  rel?: string;
  anchor?: string;
  noindex?: boolean;
  canonicalUrl?: string;
  anchorPresent?: boolean;
  error?: string;
  responseMs?: number;
};

const denied = new BlockList();
for (const [ip, bits] of [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.0.2.0", 24],
  ["192.88.99.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["198.51.100.0", 24],
  ["203.0.113.0", 24],
  ["224.0.0.0", 3],
] as const)
  denied.addSubnet(ip, bits, "ipv4");
for (const [ip, bits] of [
  ["2001::", 23],
  ["2001:db8::", 32],
  ["2002::", 16],
  ["3fff::", 20],
] as const) {
  denied.addSubnet(ip, bits, "ipv6");
}
const globalV6 = new BlockList();
globalV6.addSubnet("2000::", 3, "ipv6");

export function publicIp(address: string) {
  return isIP(address) === 4
    ? !denied.check(address, "ipv4")
    : isIP(address) === 6 &&
        globalV6.check(address, "ipv6") &&
        !denied.check(address, "ipv6");
}

export function safePageUrl(value: string) {
  const url = new URL(value);
  const host = url.hostname.replace(/^\[|\]$/g, "").replace(/\.$/, "");
  if (
    !["http:", "https:"].includes(url.protocol) ||
    url.username ||
    url.password ||
    url.port ||
    host.length > 253 ||
    (!host.includes(".") && !isIP(host)) ||
    /(?:^|\.)(?:localhost|local|internal|home|test|invalid)$/i.test(host) ||
    (isIP(host) && !publicIp(host))
  )
    throw new Error("url_not_allowed");
  return { url, host };
}

export function urlKey(value: string) {
  try {
    const url = new URL(value);
    if (
      !["http:", "https:"].includes(url.protocol) ||
      url.username ||
      url.password
    )
      return null;
    const query = url.search
      .slice(1)
      .split("&")
      .filter(
        (part) => part && !/^(utm_.*|fbclid|gclid)$/i.test(part.split("=")[0]),
      )
      .join("&");
    return `${url.host.toLowerCase().replace(/^www\./, "")}${url.pathname.replace(/\/+$/, "")}${query ? `?${query}` : ""}`;
  } catch {
    return null;
  }
}

const ignored = new Set(["script", "style", "noscript", "template"]);
function visible(node: Parameters<typeof DomUtils.getText>[0]): string {
  if (Array.isArray(node)) return node.map(visible).join("");
  if (node.type === "text") return node.data;
  if (
    "attribs" in node &&
    (ignored.has(node.name) ||
      "hidden" in node.attribs ||
      node.attribs["aria-hidden"] === "true" ||
      /(?:^|;)\s*(?:display\s*:\s*none|visibility\s*:\s*hidden)/i.test(
        node.attribs.style ?? "",
      ))
  )
    return "";
  if (node.type === "tag" && node.name === "br") return " ";
  return "children" in node ? visible(node.children) : "";
}
const collapsed = (value: string) =>
  value.replace(/\s+/gu, " ").trim().toLowerCase();
function resolved(value: string | undefined, base: string) {
  if (!value) return undefined;
  try {
    const parsed = new URL(value, base);
    return ["http:", "https:"].includes(parsed.protocol) &&
      !parsed.username &&
      !parsed.password
      ? parsed.href.slice(0, 4096)
      : undefined;
  } catch {
    return undefined;
  }
}

export function inspectHtml(
  html: string,
  page: string,
  anchor: string,
  target: string,
  robots = "",
  checkAnchorText = false,
): LinkResult {
  if (
    !html.trim() ||
    /<title[^>]*>\s*(just a moment|attention required|access denied|verify (?:you are|that you are))/i.test(
      html,
    ) ||
    (html.length < 60000 &&
      /(?:cf-chl|challenges\.cloudflare\.com|\/cdn-cgi\/challenge-platform|verify you are human|enable javascript and cookies to continue)/i.test(
        html,
      ))
  ) {
    return { result: "unverifiable", error: "challenge_or_empty" };
  }
  const doc = parseDocument(html);
  const byTag = (name: string) =>
    DomUtils.getElementsByTagName(name, doc.children, true);
  const base =
    resolved(
      byTag("base").find((tag) => tag.attribs.href)?.attribs.href,
      page,
    ) ?? page;
  const metadata = byTag("meta");
  const noindex = /\b(?:noindex|none)\b/i.test(
    [
      robots,
      ...metadata
        .filter((tag) => /^(robots|googlebot)$/i.test(tag.attribs.name ?? ""))
        .map((tag) => tag.attribs.content ?? ""),
    ].join(","),
  );
  const canonicalUrl = resolved(
    byTag("link").find((tag) => /\bcanonical\b/i.test(tag.attribs.rel ?? ""))
      ?.attribs.href,
    base,
  );
  const body = byTag("body")[0] ?? doc;
  const warnings = {
    ...(checkAnchorText && {
      anchorPresent: collapsed(visible(body)).includes(collapsed(anchor)),
    }),
    noindex,
    canonicalUrl:
      canonicalUrl && urlKey(canonicalUrl) !== urlKey(page)
        ? canonicalUrl
        : undefined,
  };
  const expectedTarget = urlKey(target);
  if (!expectedTarget)
    return { result: "unverifiable", error: "invalid_target", ...warnings };
  const links = byTag("a").flatMap((tag) => {
    for (
      let parent: typeof tag.parent | typeof tag = tag;
      parent;
      parent = parent.parent
    ) {
      if (
        "attribs" in parent &&
        (ignored.has(parent.name) ||
          "hidden" in parent.attribs ||
          parent.attribs["aria-hidden"] === "true" ||
          /display\s*:\s*none|visibility\s*:\s*hidden/i.test(
            parent.attribs.style ?? "",
          ))
      )
        return [];
    }
    const destination = resolved(tag.attribs.href, base);
    return destination && urlKey(destination) === expectedTarget
      ? [
          {
            anchor: visible(tag).replace(/\s+/gu, " ").trim().slice(0, 500),
            rel: tag.attribs.rel?.slice(0, 200),
          },
        ]
      : [];
  });
  const exact = links.filter(
    (link) => collapsed(link.anchor) === collapsed(anchor),
  );
  const regular = exact.find(
    (link) =>
      !/(?:^|\s)(?:nofollow|sponsored|ugc)(?:\s|$)/i.test(link.rel ?? ""),
  );
  if (regular) return { result: "verified", ...regular, ...warnings };
  if (exact.length)
    return { result: "verified_nofollow", ...exact[0], ...warnings };
  if (links.length)
    return { result: "verified_anchor_changed", ...links[0], ...warnings };
  if (collapsed(visible(byTag("body")[0] ?? doc)).length < 35)
    return { result: "unverifiable", error: "insufficient_html", ...warnings };
  return { result: "not_found", ...warnings };
}

async function getPinned(value: string, signal: AbortSignal) {
  const { url, host } = safePageUrl(value);
  const addresses = isIP(host)
    ? [{ address: host, family: isIP(host) }]
    : await new Promise<Awaited<ReturnType<typeof resolveHost>>>(
        (resolve, reject) => {
          const abort = () => reject(new Error("timeout"));
          signal.addEventListener("abort", abort, { once: true });
          resolveHost(host)
            .then(resolve, reject)
            .finally(() => signal.removeEventListener("abort", abort));
        },
      );
  signal.throwIfAborted();
  if (!addresses.length || addresses.some(({ address }) => !publicIp(address)))
    throw new Error("dns_not_allowed");
  const ip = addresses.find((item) => item.family === 4) ?? addresses[0];
  const transport = url.protocol === "https:" ? httpsRequest : httpRequest;
  return new Promise<IncomingMessage>((resolve, reject) => {
    const request = transport(
      url,
      {
        method: "GET",
        signal,
        agent: false,
        family: ip.family,
        lookup: (_hostname, _options, callback) =>
          callback(null, ip.address, ip.family),
        headers: {
          "User-Agent": "CollabioLinkChecker/1.0 (+https://collabio.online)",
          Accept: "text/html",
          "Accept-Encoding": "gzip, br, deflate",
        },
      },
      resolve,
    );
    request.on("error", reject);
    request.end();
  });
}

function resolveHost(host: string) {
  return lookup(host, { all: true });
}

async function readHtml(response: IncomingMessage) {
  const maximum = 2 * 1024 * 1024;
  if (Number(response.headers["content-length"]) > maximum) {
    response.destroy();
    throw new Error("body_too_large");
  }
  const encoding = response.headers["content-encoding"];
  const decoder =
    encoding === "gzip"
      ? createGunzip()
      : encoding === "br"
        ? createBrotliDecompress()
        : encoding === "deflate"
          ? createInflate()
          : null;
  if (encoding && encoding !== "identity" && !decoder) {
    response.destroy();
    throw new Error("unsupported_encoding");
  }
  if (decoder) response.on("error", (error) => decoder.destroy(error));
  const stream = decoder ? response.pipe(decoder) : response;
  const chunks: Buffer[] = [];
  let bytes = 0;
  try {
    for await (const chunk of stream) {
      const buffer = Buffer.from(chunk);
      bytes += buffer.length;
      if (bytes > maximum) throw new Error("body_too_large");
      chunks.push(buffer);
    }
  } finally {
    response.destroy();
    decoder?.destroy();
  }
  return Buffer.concat(chunks).toString("utf8");
}

export type DomainGate = (
  host: string,
) => Promise<(() => Promise<void>) | null>;

export function checkLink(
  page: string,
  anchor: string,
  target: string,
  gate?: DomainGate,
  checkAnchorText = false,
) {
  return checkLinkWithTransport(
    page,
    anchor,
    target,
    getPinned,
    10000,
    gate,
    checkAnchorText,
  );
}

export async function checkLinkWithTransport(
  page: string,
  anchor: string,
  target: string,
  transport: (url: string, signal: AbortSignal) => Promise<IncomingMessage>,
  timeout = 10000,
  gate?: DomainGate,
  checkAnchorText = false,
): Promise<LinkResult> {
  const started = Date.now();
  const signal = AbortSignal.timeout(timeout);
  let finalUrl = page;
  const result = (output: LinkResult) => ({
    ...output,
    responseMs: Date.now() - started,
  });
  try {
    for (let redirects = 0; redirects <= 5; redirects++) {
      signal.throwIfAborted();
      const { host } = safePageUrl(finalUrl);
      const release = await gate?.(host.toLowerCase().replace(/^www\./, ""));
      if (gate && !release)
        return result({ result: "unverifiable", error: "domain_busy" });
      try {
        const response = await transport(finalUrl, signal);
        const httpStatus = response.statusCode ?? 0;
        if (
          [301, 302, 303, 307, 308].includes(httpStatus) &&
          response.headers.location
        ) {
          response.destroy();
          if (redirects === 5)
            return result({
              result: "unverifiable",
              error: "too_many_redirects",
            });
          finalUrl = new URL(response.headers.location, finalUrl).href;
          continue;
        }
        const base = { httpStatus, finalUrl };
        if (
          response.headers["cf-mitigated"] ||
          httpStatus !== 200 ||
          !/^text\/html\b/i.test(response.headers["content-type"] ?? "")
        ) {
          response.destroy();
          return result({
            ...base,
            result:
              !response.headers["cf-mitigated"] &&
              (httpStatus === 404 || httpStatus === 410)
                ? "page_gone"
                : "unverifiable",
            error: httpStatus === 200 ? "unreadable" : undefined,
          });
        }
        const html = await readHtml(response);
        const output = inspectHtml(
          html,
          finalUrl,
          anchor,
          target,
          String(response.headers["x-robots-tag"] ?? ""),
          checkAnchorText,
        );
        if (redirects && output.result !== "unverifiable") {
          return result({
            ...base,
            ...output,
            result: "redirected",
            match: output.result as LinkResult["match"],
          });
        }
        return result({ ...base, ...output });
      } finally {
        await release?.();
      }
    }
  } catch (error) {
    const known = [
      "url_not_allowed",
      "dns_not_allowed",
      "body_too_large",
      "unsupported_encoding",
    ];
    const code =
      error instanceof Error && known.includes(error.message)
        ? error.message
        : "network_error";
    return result({
      result: "unverifiable",
      error: signal.aborted ? "timeout" : code,
    });
  }
  return result({ result: "unverifiable", error: "redirect_failed" });
}

export function extractArticleText(html: string) {
  const root = parseDocument(html);
  const base =
    DomUtils.findOne((element) => element.name === "article", root.children) ??
    DomUtils.findOne((element) => element.name === "main", root.children) ??
    root;
  const omit = new Set([
    "script",
    "style",
    "nav",
    "footer",
    "aside",
    "template",
    "noscript",
    "header",
    "form",
  ]);
  const paragraphs: string[] = [];
  function visit(node: typeof root | (typeof root.children)[number]) {
    if (DomUtils.isTag(node)) {
      if (
        omit.has(node.name) ||
        "hidden" in node.attribs ||
        node.attribs["aria-hidden"] === "true"
      )
        return;
      if (/^(p|li|h[1-6]|blockquote)$/.test(node.name)) {
        const value = visible(node).replace(/\s+/gu, " ").trim();
        if (value) paragraphs.push(value);
        return;
      }
    }
    if ("children" in node) for (const child of node.children) visit(child);
  }
  visit(base);
  return paragraphs.join("\n\n").slice(0, 12000);
}

export async function fetchArticleText(page: string) {
  const signal = AbortSignal.timeout(8000);
  let url = page;
  for (let redirects = 0; redirects <= 5; redirects++) {
    const response = await getPinned(url, signal);
    const status = response.statusCode ?? 0;
    const location = response.headers.location;
    if ([301, 302, 303, 307, 308].includes(status) && location) {
      response.destroy();
      url = new URL(location, url).href;
      continue;
    }
    if (
      status !== 200 ||
      response.headers["cf-mitigated"] ||
      !/^text\/html\b/i.test(response.headers["content-type"] ?? "")
    ) {
      response.destroy();
      break;
    }
    const article = extractArticleText(await readHtml(response));
    if (article.length >= 55) return article;
    break;
  }
  throw new Error("article_unavailable");
}
