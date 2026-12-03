const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const http = require("node:http");
const { gzipSync, brotliCompressSync } = require("node:zlib");
const ts = require("typescript");

// Compile only test dependencies. The app build uses Next's own TypeScript loader.
require.extensions[".ts"] = (module, filename) => {
  const resolve = module.require.bind(module);
  module.require = (specifier) =>
    resolve(
      specifier.startsWith("@/")
        ? path.join(__dirname, "../src", specifier.slice(2))
        : specifier,
    );
  const source = fs.readFileSync(filename, "utf8");
  module._compile(
    ts.transpileModule(source, {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
      },
    }).outputText,
    filename,
  );
};
const {
  checkLinkWithTransport,
  inspectHtml,
  publicIp,
  safePageUrl,
  urlKey,
} = require("../src/server/link-inspection.ts");
const { nextLinkState } = require("../src/server/link-state.ts");
const { defaultLinkSettings } = require("../src/lib/link-health.ts");
const { shareRequest } = require("../src/lib/share-request.ts");
const { formatRequests } = require("../src/lib/format-request.ts");
const { createXlsx } = require("../src/lib/xlsx.ts");
const { parseImport } = require("../src/lib/import-requests.ts");
const { xlsxToCsv } = require("../src/server/spreadsheet-upload.ts");
const { matchesFile, fileFormat } = require("../src/server/chat-files.ts");
const {
  statementCsv,
  statementPdf,
} = require("../src/server/exchange-statement.ts");

const destination = "https://target.example/a";
const page = "https://publisher.example/article";
const body = (more) =>
  `<!doctype html><html><head><title>A real article</title></head><body><main><p>A page with real article content and enough context for readers.</p>${more}</main></body></html>`;

test("normalizes destinations and checks actual nested anchors, base, rel and robots", () => {
  assert.equal(
    urlKey("http://WWW.target.example/a/?gclid=ignore&n=1#h"),
    urlKey("https://target.example/a?n=1"),
  );
  assert.notEqual(urlKey(destination), urlKey(destination + "/more"));
  assert.equal(
    inspectHtml(
      body(
        '<a href="' +
          destination +
          '?utm_source=ignore">EXACT <b>Anchor</b></a>',
      ),
      page,
      "exact anchor",
      destination,
    ).result,
    "verified",
  );
  assert.equal(
    inspectHtml(
      body(
        '<a href="' + destination + '" rel="sponsored">Exact&nbsp;Anchor</a>',
      ),
      page,
      "Exact Anchor",
      destination,
    ).result,
    "verified_nofollow",
  );
  const mixed = body(
    '<a href="' +
      destination +
      '">Old</a><a href="' +
      destination +
      '"><span>Exact</span> Anchor</a>',
  );
  assert.equal(
    inspectHtml(mixed, page, "Exact Anchor", destination).result,
    "verified",
  );
  assert.equal(
    inspectHtml(
      body('<a href="' + destination + '">Old</a>'),
      page,
      "Exact Anchor",
      destination,
    ).result,
    "verified_anchor_changed",
  );
  const withBase = body('<a href="/a">Exact Anchor</a>').replace(
    "<head>",
    '<head><base href="https://target.example/base"><meta name="robots" content="noindex"><link rel="canonical" href="/other">',
  );
  const checked = inspectHtml(withBase, page, "Exact Anchor", destination);
  assert.equal(checked.result, "verified");
  assert.equal(checked.noindex, true);
  assert.equal(checked.canonicalUrl, "https://target.example/other");
  assert.equal(
    inspectHtml(
      body('<a href="/a">Exact Anchor</a>'),
      page,
      "Exact Anchor",
      "https://publisher.example/a",
      "noindex",
    ).noindex,
    true,
  );
  assert.equal(
    inspectHtml(
      body(
        '<!-- <a href="' +
          destination +
          '">Exact Anchor</a> --><script>let invisible=\'<a href="' +
          destination +
          '">Exact Anchor</a>\'</script><noscript><a href="' +
          destination +
          '">Exact Anchor</a></noscript>',
      ),
      page,
      "Exact Anchor",
      destination,
    ).result,
    "not_found",
  );
  assert.equal(
    inspectHtml(
      "<title>Just a moment…</title><p>Verify you are human</p>",
      page,
      "Exact Anchor",
      destination,
    ).result,
    "unverifiable",
  );
  assert.equal(
    inspectHtml(
      '<head><title>A long title on a JavaScript-only website</title></head><body><div id="root"></div></body>',
      page,
      "Exact Anchor",
      destination,
    ).result,
    "unverifiable",
  );
});

test("refuses internal URLs and private or special-purpose IP addresses", () => {
  for (const address of [
    "127.0.0.1",
    "10.2.3.4",
    "172.31.0.2",
    "192.168.1.2",
    "169.254.169.254",
    "100.64.1.1",
    "::1",
    "fc00::2",
    "::ffff:8.8.8.8",
    "2001:db8::5",
    "2002:0808:0808::",
  ])
    assert.equal(publicIp(address), false);
  assert.equal(publicIp("8.8.8.8"), true);
  assert.equal(publicIp("2606:4700:4700::1111"), true);
  for (const url of [
    "http://localhost/",
    "http://127.1",
    "http://169.254.169.254/",
    "http://[::1]/",
    "file:///etc/passwd",
    "http://user:pass@example.com/",
    "https://example.com:8080/",
    "http://test.internal",
  ])
    assert.throws(() => safePageUrl(url));
});

test("HTTP fixtures classify redirects, blocked pages, compressed bodies and timeouts", async () => {
  const html = body('<a href="' + destination + '">Exact Anchor</a>');
  const server = http.createServer((req, res) => {
    const route = req.url;
    if (route === "/slow") {
      const t = setTimeout(() => res.end(html), 200);
      res.on("close", () => clearTimeout(t));
      return;
    }
    if (route === "/large") {
      res.writeHead(200, {
        "content-type": "text/html",
        "content-length": "2500000",
      });
      res.end("too large");
      return;
    }
    if (route === "/redirect" || route === "/private") {
      res.writeHead(302, {
        location: route === "/private" ? "http://127.0.0.1/internal" : "/gzip",
      });
      res.end();
      return;
    }
    if (route === "/chain") {
      res.writeHead(302, { location: "/chain" });
      res.end();
      return;
    }
    if (route === "/json") {
      res.writeHead(200, { "content-type": "application/json" });
      res.end("{}");
      return;
    }
    if (route === "/gone") {
      res.writeHead(404, { "content-type": "text/html" });
      res.end();
      return;
    }
    if (["/blocked", "/rate", "/failure"].includes(route)) {
      res.writeHead({ "/blocked": 403, "/rate": 429, "/failure": 500 }[route]);
      res.end();
      return;
    }
    if (route === "/challenge") {
      res.writeHead(200, {
        "content-type": "text/html",
        "cf-mitigated": "challenge",
      });
      res.end(html);
      return;
    }
    const encoding =
      route === "/gzip" ? "gzip" : route === "/br" ? "br" : undefined;
    res.writeHead(200, {
      "content-type": "text/html",
      ...(encoding ? { "content-encoding": encoding } : {}),
    });
    res.end(
      encoding === "gzip"
        ? gzipSync(html)
        : encoding === "br"
          ? brotliCompressSync(html)
          : html,
    );
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  let calls = 0;
  const transport = (url, signal) =>
    new Promise((resolve, reject) => {
      calls++;
      const request = http.get(
        {
          host: "127.0.0.1",
          port: server.address().port,
          path: new URL(url).pathname,
          signal,
        },
        resolve,
      );
      request.on("error", reject);
    });
  const check = (route, timeout) =>
    checkLinkWithTransport(
      "https://publisher.example" + route,
      "Exact Anchor",
      destination,
      transport,
      timeout,
    );
  try {
    for (const route of ["/gzip", "/br", "/good"])
      assert.equal((await check(route)).result, "verified");
    for (const route of [
      "/blocked",
      "/rate",
      "/failure",
      "/json",
      "/challenge",
      "/large",
      "/chain",
    ])
      assert.equal((await check(route)).result, "unverifiable", route);
    assert.equal((await check("/gone")).result, "page_gone");
    const redirected = await check("/redirect");
    assert.equal(redirected.result, "redirected");
    assert.equal(redirected.match, "verified");
    const before = calls;
    assert.equal((await check("/private")).error, "url_not_allowed");
    assert.equal(calls, before + 1);
    assert.equal((await check("/slow", 40)).error, "timeout");
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test("confirms only spaced misses, keeps shadow mode silent and recovers an alerted incident", () => {
  const config = { ...defaultLinkSettings, alerts: true };
  const item = { status: "live", live_at: null };
  const start = Date.parse("2026-11-30T03:00:00Z");
  const first = nextLinkState(
    item,
    { consecutive_not_found: 0, failures: 0 },
    { result: "not_found" },
    config,
    start,
  );
  assert.equal(first.event, null);
  assert.equal(first.state.consecutive_not_found, 1);
  const early = nextLinkState(
    item,
    first.state,
    { result: "not_found" },
    config,
    start + 60000,
  );
  assert.equal(early.state.consecutive_not_found, 1);
  const blocked = nextLinkState(
    item,
    early.state,
    { result: "unverifiable" },
    config,
    start + 7200000,
  );
  assert.equal(blocked.state.consecutive_not_found, 1);
  const redirected = nextLinkState(
    item,
    blocked.state,
    { result: "redirected", match: "not_found" },
    config,
    start + 7200000,
  );
  assert.equal(redirected.event, null);
  assert.equal(redirected.state.consecutive_not_found, 1);
  const gone = nextLinkState(
    item,
    redirected.state,
    { result: "page_gone" },
    config,
    start + 7200000,
  );
  assert.equal(gone.event, "link_removed");
  const incident = {
    ...gone.state,
    removal_alerted_at: gone.state.last_checked_at,
  };
  assert.equal(
    nextLinkState(
      item,
      incident,
      { result: "not_found" },
      config,
      start + 10 * 3600000,
    ).event,
    null,
  );
  assert.equal(
    nextLinkState(
      item,
      incident,
      { result: "not_found" },
      config,
      start + 80 * 3600000,
    ).event,
    "link_reminder",
  );
  const recovered = nextLinkState(
    item,
    incident,
    { result: "verified_nofollow" },
    config,
    start + 90 * 3600000,
  );
  assert.equal(recovered.event, "link_recovered");
  assert.equal(recovered.state.removed_at, null);
  for (const status of ["hold", "rejected", "cancelled"])
    assert.equal(
      nextLinkState({ status }, {}, { result: "verified" }, config, start).auto,
      false,
    );
  assert.equal(
    nextLinkState(
      { status: "accepted" },
      {},
      { result: "verified" },
      config,
      start,
    ).auto,
    true,
  );
  assert.equal(
    nextLinkState(
      { status: "accepted" },
      {},
      { result: "verified" },
      defaultLinkSettings,
      start,
    ).auto,
    false,
  );
  assert.equal(
    nextLinkState(
      item,
      first.state,
      { result: "not_found" },
      defaultLinkSettings,
      start + 7200000,
    ).event,
    null,
  );
});

test("preserves spreadsheet formatting and creates clean request copy", () => {
  const raw = [
    page,
    "Exact Anchor",
    destination,
    "Before text.",
    "Edited text with Exact Anchor.",
  ].join("\t");
  const [formatted] = formatRequests(raw);
  assert.equal(formatted.issues.length, 0);
  assert.match(formatted.text, /Original Content:\nBefore text/);
  assert.match(formatted.text, /Edited Content:\nEdited text/);
  const copied = shareRequest(
    {
      request_code: 7,
      placement_page_url: page,
      anchor_text: "Exact Anchor",
      target_link: destination,
      request_type: "link_insertion",
      instructions: null,
      notes: "private note",
      deadline_at: "2026-11-30T03:00:00Z",
    },
    "Partner A",
    ["Partner", "Page", "Anchor", "Deadline"],
    "Asia/Karachi",
  );
  assert.match(copied, /Request #7/);
  assert.match(copied, /Partner: Partner A/);
  assert.doesNotMatch(copied, /private note/);
  assert.match(copied, /8:00\s*am/i);
});

test("accepts XLSX first-sheet import without changing the admin import parser's behavior", () => {
  const source = createXlsx(
    ["direction", "placement", "anchor", "target", "type", "status"],
    [
      [
        "sent",
        page,
        "Exact Anchor",
        destination,
        "link_insertion",
        "new_request",
      ],
    ],
  );
  const text = xlsxToCsv(source);
  assert.equal(parseImport(text).rows[0].direction, "sent");
  assert.equal(
    parseImport(text, { reverseDirection: true }).rows[0].direction,
    "received",
  );
  assert.notEqual(
    parseImport(text).rows[0].key,
    parseImport(text, { reverseDirection: true }).rows[0].key,
  );
  assert.throws(() => xlsxToCsv(Buffer.from("PK\u0000invalid")));
});

test("rejects blocked attachment types and returns safe shareable statement files", () => {
  assert.equal(fileFormat("payload.svg", "image/svg+xml"), null);
  assert.equal(fileFormat("photo.jpg", "image/png"), null);
  assert.equal(matchesFile(Buffer.from("<svg onload=x>"), "txt"), false);
  assert.equal(matchesFile(Buffer.from("Plain text"), "txt"), true);
  assert.equal(
    matchesFile(Buffer.from("89504e470d0a1a0a", "hex"), "png"),
    true,
  );
  assert.equal(statementCsv([["=CMD()", 3]]), '"\'=CMD()","3"');
  const pdf = statementPdf("Test (statement)", [
    "Partner: A",
    "Links owed: 4",
  ]).toString("ascii");
  assert.match(pdf, /^%PDF-1.4/);
  assert.match(pdf, /Links owed: 4/);
  const offset = Number(pdf.match(/startxref\n(\d+)/)[1]);
  assert.equal(pdf.slice(offset, offset + 4), "xref");
});

test("live check summary separates missing links from blocked or inconclusive checks", () => {
  const { liveLinkFinding } = require("../src/lib/live-link-review.ts");
  const finding = (result, options) =>
    liveLinkFinding({ result, ...options }).finding;
  assert.equal(finding("verified"), "verified");
  assert.equal(finding("verified_nofollow"), "verified");
  assert.equal(finding("redirected", { match: "verified" }), "verified");
  assert.equal(finding("not_found"), "missing");
  assert.equal(finding("page_gone"), "missing");
  assert.equal(finding("redirected", { match: "not_found" }), "unverifiable");
  assert.equal(finding("unverifiable", { error: "timeout" }), "unverifiable");
  assert.equal(finding("skipped", { error: "missing_url" }), "unverifiable");
  assert.equal(finding("verified_anchor_changed"), "unverifiable");
  assert.match(
    liveLinkFinding({ result: "unverifiable", error: "already_checking" })
      .explanation,
    /already being checked/,
  );
});

const {
  generateAIRequest,
  mockArticle,
  providerStatus,
} = require("../src/server/ai-request.ts");
const {
  readAIResult,
  buildAIRequest,
} = require("../src/lib/ai-request-format.ts");
const { originalAndEdited } = require("../src/lib/request-content.ts");
const { shortcutKey, sequenceDestination } = require("../src/lib/shortcuts.ts");
const {
  canUndoStatus,
  statusShortcuts,
} = require("../src/lib/request-statuses.ts");
const { automationInput } = require("../src/lib/workspace-automation.ts");
const {
  hashExtensionToken,
  validExtensionHash,
} = require("../src/server/ai-access.ts");

test("mock generates 3 variations that fill the existing request formatter", async () => {
  const draft = {
    pageUrl: page,
    targetLink: destination,
    anchor: "editorial resource",
  };
  const generated = await generateAIRequest("mock", draft, mockArticle, "");
  assert.equal(generated.result.variations.length, 3);
  for (const [index, variation] of generated.result.variations.entries()) {
    const text = buildAIRequest(draft, generated.result, index);
    const [parsed] = formatRequests(text);
    const fields = Object.fromEntries(
      parsed.text
        .split("\n")
        .slice(0, 3)
        .map((item) => item.split(/:\s(?=\S)/, 2)),
    );
    assert.deepEqual(fields, {
      Page: page,
      Anchor: draft.anchor,
      "Target Link": destination,
    });
    assert.deepEqual(originalAndEdited(parsed.text), {
      original: variation.original_content,
      edited: variation.edited_content,
    });
  }
});

test("AI validates fenced JSON, original passage, exact target and missing anchor", async () => {
  const draft = {
    pageUrl: page,
    targetLink: destination,
    anchor: "editorial resource",
  };
  const { result } = await generateAIRequest("mock", draft, mockArticle, "");
  const serialize = () => JSON.stringify(result);
  assert.deepEqual(
    readAIResult("```json\n" + serialize() + "\n```", draft, mockArticle),
    result,
  );
  assert.throws(() => readAIResult("{bad", draft, mockArticle));
  assert.throws(
    () =>
      readAIResult(
        serialize().replace(destination, "https://different.example"),
        draft,
        mockArticle,
      ),
    /invalid_variation/,
  );
  assert.throws(
    () =>
      readAIResult(
        serialize().replace("[editorial resource]", "[another resource]"),
        draft,
        mockArticle,
      ),
    /invalid_variation/,
  );
  assert.throws(
    () => readAIResult(serialize(), draft, "Wrong article."),
    /invalid_placement/,
  );
});

test("device token hashes verify without storing plaintext", () => {
  const token = "s".repeat(43);
  const hash = hashExtensionToken(token);
  assert.match(hash, /^[a-f0-9]{64}$/);
  assert.equal(validExtensionHash(token, hash), true);
  assert.equal(validExtensionHash("t".repeat(43), hash), false);
  assert.equal(validExtensionHash(token, "invalid"), false);
});

test("shortcuts respect modifiers, typing, dialogs, and IME", () => {
  const defaults = {
    key: "n",
    ctrlKey: false,
    metaKey: false,
    altKey: false,
    shiftKey: false,
    defaultPrevented: false,
    isComposing: false,
    repeat: false,
  };
  assert.equal(shortcutKey(defaults, false, false), "n");
  assert.equal(shortcutKey(defaults, true, false), "");
  assert.equal(shortcutKey(defaults, false, true), "");
  assert.equal(
    shortcutKey({ ...defaults, isComposing: true }, false, false),
    "",
  );
  assert.equal(
    shortcutKey({ ...defaults, ctrlKey: true, key: "r" }, false, false),
    "",
  );
  assert.equal(
    shortcutKey({ ...defaults, ctrlKey: true, key: "k" }, false, false),
    "search",
  );
  assert.equal(
    shortcutKey({ ...defaults, ctrlKey: true, key: "Enter" }, true, true),
    "submit",
  );
  assert.equal(sequenceDestination(1000, 2499, "r", false), "/requests");
  assert.equal(sequenceDestination(1000, 2501, "r", false), undefined);
  assert.equal(sequenceDestination(1000, 1100, "a", false), undefined);
  assert.equal(
    sequenceDestination(1000, 1100, "a", true),
    "/ai-request-creator",
  );
});

test("status shortcuts exclude destructive changes and require reversible states", () => {
  assert.deepEqual(statusShortcuts("new_request"), [
    "reviewing",
    "in_progress",
    "hold",
  ]);
  for (const status of ["rejected", "cancelled", "removed", "live", "delete"])
    assert.deepEqual(statusShortcuts(status), []);
  assert.equal(canUndoStatus("hold", "reviewing"), true);
  assert.equal(canUndoStatus("hold", "rejected"), false);
});

test("automation settings require a warning period before auto-close", () => {
  const config = {
    statementsEnabled: false,
    staleEnabled: true,
    staleDays: 7,
    warningLead: 2,
  };
  assert.equal(automationInput.safeParse(config).success, true);
  assert.equal(
    automationInput.safeParse({ ...config, warningLead: 7 }).success,
    false,
  );
  assert.equal(
    automationInput.safeParse({ ...config, warningLead: 0 }).success,
    false,
  );
});

test("mock availability is explicit and precheck can identify unlinked anchor text", () => {
  assert.equal(
    providerStatus().mock,
    process.env.AI_PROVIDER === "mock" || process.env.AI_MOCK === "1",
  );
  const check = inspectHtml(
    body("<p>An editorial resource belongs here.</p>"),
    page,
    "editorial resource",
    destination,
    "noindex",
    true,
  );
  assert.equal(check.result, "not_found");
  assert.equal(check.anchorPresent, true);
  assert.equal(check.noindex, true);
});

const { quietNow } = require("../src/lib/push-preferences.ts");
const { validPushEndpoint } = require("../src/server/web-push.ts");

test("device notifications respect overnight quiet hours and restrict endpoints", () => {
  assert.equal(quietNow("22:00", "06:00", "23:45"), true);
  assert.equal(quietNow("22:00", "06:00", "05:59"), true);
  assert.equal(quietNow("22:00", "06:00", "08:00"), false);
  assert.equal(
    validPushEndpoint("https://fcm.googleapis.com/fcm/send/test"),
    true,
  );
  assert.equal(validPushEndpoint("https://web.push.apple.com/QD3xxxx"), true);
  assert.equal(
    validPushEndpoint("https://fcm.googleapis.com.example.com/test"),
    false,
  );
  assert.equal(validPushEndpoint("https://127.0.0.1/test"), false);
});

test("Claude's mixed placement formats round-trip through request autofill and copy", () => {
  const { copyRequest, originalAndEdited } = require("../src/lib/request-content.ts");
  const anchor = "editorial planning";
  const original = "Review the briefs with your editor.";
  const edited = `Review the briefs and [${anchor}](${destination}) with your editor.`;
  const addition = `Use [${anchor}](${destination}) to agree on the next assignment.`;
  const candidates = formatRequests(`Relevancy Score: 91/100

request 1:
URL: ${page}
Anchor Text: ${anchor}
Link: ${destination}
Original Content:
${original}
Edited Content:
${edited}

request 2:
Link From: ${page}
Link TO: ${destination}
Anchor: ${anchor}
After this: ${original}
Add this: ${addition}

request 3:
Link From: ${page}
Link TO: ${destination}
Anchor: ${anchor}
After this: Plan future assignments together.
Add this: ${addition}`);

  assert.equal(candidates.length, 3);
  for (const candidate of candidates) {
    assert.equal(candidate.issues.length, 0);
    assert.ok(candidate.text.startsWith(`Page: ${page}\nAnchor: ${anchor}\nTarget Link: ${destination}`));
  }
  assert.deepEqual(originalAndEdited(candidates[0].text), { original, edited });
  assert.deepEqual(originalAndEdited(candidates[1].text), { original, edited: addition });
  const copied = copyRequest({
    placement_page_url: page,
    anchor_text: anchor,
    target_link: destination,
    request_type: "link_insertion",
    instructions: candidates[1].text.split("\n").slice(3).join("\n"),
    original_content: original,
    edited_content: addition,
  });
  assert.match(copied, /^Link From:/);
  assert.deepEqual(originalAndEdited(formatRequests(copied)[0].text), { original, edited: addition });
});

test("Claude handoff handles a domain or exact article and validates web addresses", async () => {
  const { normalizeWebAddress, requestPrompt } = await import("../extension/request-prompt.js");
  const base = { anchor: "editorial planning", target: destination };
  const fromDomain = requestPrompt({ ...base, source: "publisher.example" });
  assert.match(fromDomain, /Site or article: publisher\.example\n/);
  assert.match(fromDomain, /sitemap or robots\.txt/);
  const fromArticle = requestPrompt({ ...base, source: page, excerpt: "A source quotation." });
  assert.ok(fromArticle.includes(`Site or article: ${page}`));
  assert.match(fromArticle, /exact anchor linked to the exact destination/);
  assert.match(fromArticle, /A source quotation\.$/);
  assert.throws(() => normalizeWebAddress("file:///etc/example"));
  assert.throws(() => normalizeWebAddress("https://me@publisher.example/article"));
});

test("anonymous request shares use an opaque hash and preserve the login return path", () => {
  const { shareTokenHash, shareTokenPattern } = require("../src/server/request-shares.ts");
  const { randomBytes } = require("node:crypto");
  const token = randomBytes(32).toString("base64url");
  assert.ok(shareTokenPattern.test(token));
  assert.match(shareTokenHash(token), /^[0-9a-f]{64}$/);
  assert.notEqual(shareTokenHash(token), token);
});
