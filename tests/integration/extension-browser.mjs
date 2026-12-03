import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import http from "node:http";
import fs from "node:fs/promises";
import path from "node:path";
import bin from "@sparticuz/chromium";
import { chromium, expect } from "@playwright/test";
const folder = path.resolve("extension");
const out = path.resolve(
  process.env.COLLABIO_QA_OUTPUT ?? "tests/integration/.qa",
  "screenshots",
);
const site = "http://127.0.0.1:3002";
const testToken = "q".repeat(43);
let revoked = false;
let storedSelection;
let patched = false;
const sample =
  "The test blog explains how readers can use an editorial resource to evaluate a claim.";
const fixture = http.createServer(async (request, response) => {
  const url = new URL(request.url, site);
  const chunks = await Array.fromAsync(request);
  const data = chunks.length
    ? JSON.parse(Buffer.concat(chunks).toString())
    : null;
  const send = (body, status = 200, type = "application/json") => {
    response.writeHead(status, { "Content-Type": type });
    response.end(type === "application/json" ? JSON.stringify(body) : body);
  };
  if (url.pathname.startsWith("/api/")) {
    if (revoked || request.headers.authorization !== "Bearer " + testToken)
      return send({ error: "Token invalid" }, 401);
    if (request.headers.cookie)
      return send({ error: "Cookies unexpected" }, 400);
    if (url.pathname === "/api/ai/status")
      return send({
        providers: { mock: true, openai: false, anthropic: false },
        defaultProvider: "mock",
        remainingThisMonth: 8,
        enabled: true,
      });
    if (url.pathname === "/api/extension/domain")
      return send({
        history: [
          { partner: "Sample Partner", status: "live", date: "2026-01-01" },
        ],
        suggestedPartnership: "test-partner",
      });
    if (url.pathname === "/api/extension/partners")
      return send({
        partners: [{ id: "test-partner", counterpart: "Sample Partner" }],
      });
    if (url.pathname === "/api/ai/request-draft") {
      if (data.articleText !== sample || data.anchor !== "editorial resource")
        return send({ error: "Content fixture failed" }, 400);
      await new Promise((resolve) => setTimeout(resolve, 900));
      return send({
        id: "test-draft",
        texts: ["Page: https://publisher.example/blog"],
        result: {
          relevancy_score: 70,
          relevancy_reason: "This is a sample editorial fit.",
          placement: { section: "Choosing a source" },
          warnings: ["Review before sending."],
          variations: [1, 2, 3].map((i) => ({
            label: "Variation " + i,
            original_content: sample,
            edited_content:
              "Useful context: [editorial resource](https://example.com).",
          })),
        },
      });
    }
    if (url.pathname === "/api/ai/drafts/test-draft") {
      patched = data.partnershipId === "test-partner" && data.chosenIndex === 1;
      return send({ saved: true });
    }
    return send({}, 404);
  }
  if (url.pathname === "/blog")
    return send(
      "<!doctype html><article><p>" + sample + "</p></article>",
      200,
      "text/html",
    );
  if (url.pathname === "/requests")
    return send("<h1>Share landing</h1>", 200, "text/html");
  const filename = path.basename(url.pathname);
  if (
    ![
      "popup.html",
      "options.html",
      "options.js",
      "popup.js",
      "api.js",
      "request-prompt.js",
      "style.css",
    ].includes(filename)
  )
    return send({}, 404);
  return send(
    await fs.readFile(path.join(folder, filename), "utf8"),
    200,
    filename.endsWith(".js")
      ? "text/javascript"
      : filename.endsWith(".css")
        ? "text/css"
        : "text/html",
  );
});
await new Promise((resolve) => fixture.listen(3002, "127.0.0.1", resolve));
const manifest = JSON.parse(
  await fs.readFile(path.join(folder, "manifest.json"), "utf-8"),
);
assert.equal(manifest.manifest_version, 3);
for (const file of ["popup.js", "api.js", "request-prompt.js", "options.js", "background.js"])
  execFileSync(process.execPath, ["--check", path.join(folder, file)]);
const browser = await chromium.launch({
  executablePath: await bin.executablePath(),
  args: bin.args.filter(
    (flag) =>
      ![
        "--disable-web-security",
        "--allow-running-insecure-content",
        "--single-process",
      ].includes(flag),
  ),
});
try {
  const ctx = await browser.newContext({
    viewport: { width: 380, height: 760 },
    permissions: ["clipboard-read", "clipboard-write"],
  });
  await ctx.addInitScript(
    ({ site, sample }) => {
      const saved = JSON.parse(localStorage.getItem("mock-chrome") || "{}");
      const chrome = {
        storage: {
          local: {
            get: async () => saved,
            set: async (data) =>
              Object.assign(saved, data) &&
              localStorage.setItem("mock-chrome", JSON.stringify(saved)),
            remove: async (k) => {
              delete saved[k];
              localStorage.setItem("mock-chrome", JSON.stringify(saved));
            },
          },
          session: { get: async () => ({}), remove: async () => {} },
        },
        tabs: {
          query: async () => [{ id: 1 }],
          create: async ({ url }) => {
            if (url.startsWith("https://claude.ai/")) {
              sessionStorage.setItem("opened-claude", url);
            } else location.assign(url);
          },
        },
        scripting: {
          executeScript: async () => [
            {
              result: {
                url: "https://publisher.example/blog",
                title: "Test blog",
                selection: "editorial resource",
                text: sample,
              },
            },
          ],
        },
        runtime: {
          openOptionsPage: async () => location.assign(site + "/options.html"),
        },
        permissions: {
          request: async (permits) =>
            permits.origins[0] === "http://127.0.0.1/*",
        },
        action: { setBadgeText: async () => {} },
      };
      Object.defineProperty(window, "chrome", {
        value: chrome,
        configurable: true,
      });
    },
    { site, sample },
  );
  const page = await ctx.newPage();
  await page.goto(site + "/options.html");
  await page.getByLabel("Collabio URL").fill(site);
  await page.getByLabel("Device token").fill(testToken);
  await page.getByRole("button", { name: "Test connection and save" }).click();
  await expect(
    page.getByText("Connected. Extension settings saved."),
  ).toBeVisible();
  await page.getByLabel("Device token").fill("");
  await page.screenshot({ path: path.join(out, "extension-options.png") });
  await page.goto(site + "/popup.html");
  await expect(page.getByText(/Used with Sample Partner/)).toBeVisible();
  await expect(page.getByLabel("Anchor text")).toHaveValue(
    "editorial resource",
  );
  await page.getByLabel("Target link").fill("https://example.com");
  await page.screenshot({ path: path.join(out, "extension-popup-idle.png") });
  await page.getByRole("button", { name: "Open in Claude" }).click();
  await expect.poll(() => page.evaluate(() => sessionStorage.getItem("opened-claude"))).toBe("https://claude.ai/new");
  assert.match(await page.evaluate(() => navigator.clipboard.readText()), /Site or article: https:\/\/publisher.example\/blog/);
  await page.locator("details summary").click();
  await page.getByRole("button", { name: "Generate request" }).click();
  await expect(page.getByText("Generating…")).toBeVisible();
  await page.screenshot({
    path: path.join(out, "extension-popup-loading.png"),
  });
  await expect(page.getByRole("radio")).toHaveCount(3);
  await page.getByRole("radio", { name: /Variation 2/ }).check();
  await page.getByRole("button", { name: "Copy request" }).click();
  await expect(page.getByText("Request copied.")).toBeVisible();
  await page.screenshot({
    path: path.join(out, "extension-popup-result.png"),
    fullPage: true,
  });
  await page.getByRole("button", { name: "Share to partner" }).click();
  await expect(page).toHaveURL(
    /requests\?partner=test-partner&draft=test-draft/,
  );
  assert.equal(patched, true);
  revoked = true;
  await page.goto(site + "/popup.html");
  await page.locator("details summary").click();
  await expect(page.locator("#api-status")).toContainText("invalid or revoked");
  await page.screenshot({ path: path.join(out, "extension-popup-error.png") });
  console.log(
    "Chromium rendered real extension pages. Connect, generation/loading, variations, clipboard, share and revoked-token error passed with mocked Chrome APIs and mock server.",
  );
} finally {
  await browser.close();
  fixture.close();
}
