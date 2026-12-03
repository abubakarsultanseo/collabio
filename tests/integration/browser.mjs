import assert from "node:assert/strict";
import http from "node:http";
import fs from "node:fs/promises";
import path from "node:path";
import bin from "@sparticuz/chromium";
import { chromium, expect } from "@playwright/test";
import { workspaceId, requestId } from "./fixture.mjs";
const chromiumArgs = bin.args.filter(
  (flag) =>
    ![
      "--disable-web-security",
      "--allow-running-insecure-content",
      "--single-process",
    ].includes(flag),
);
const browser = await chromium.launch({
  executablePath: await bin.executablePath(),
  args: chromiumArgs,
});
const output = path.resolve(
  process.env.COLLABIO_QA_OUTPUT ?? "tests/integration/.qa",
  "screenshots",
);
const base = "http://127.0.0.1:3000";
const defaultSize = { width: 1440, height: 900 };
const account = { email: "admin@example.com", password: "fixture-password-12" };
const testing = await browser.newContext({
  viewport: defaultSize,
  permissions: ["clipboard-read", "clipboard-write"],
});
const page = await testing.newPage();
async function shot(target, name, size = defaultSize) {
  await target.setViewportSize(size);
  await target.screenshot({
    path: path.join(output, name + ".png"),
    animations: "disabled",
    fullPage: name.startsWith("ai-"),
  });
}
async function signIn(context, url) {
  const response = await context.request.post(url + "/auth/password/sign-in", {
    headers: { origin: url },
    data: account,
  });
  assert.equal(response.status(), 200, await response.text());
}
try {
  await page.goto(base + "/login");
  await expect(
    page.getByRole("heading", { name: "Sign in to Collabio" }),
  ).toBeVisible();
  assert.equal(await page.locator("html").getAttribute("data-theme"), "dark");
  const field = page.locator("input[name=password]");
  await field.fill("sample-password-12");
  await page.getByRole("button", { name: "Show password" }).click();
  await expect(field).toHaveAttribute("type", "text");
  await page.getByRole("button", { name: "Hide password" }).click();
  await expect(field).toHaveAttribute("type", "password");
  await field.fill("");
  await shot(page, "login-desktop");
  await shot(page, "login-mobile", { width: 390, height: 844 });
  await page.getByRole("button", { name: "Forgot password?" }).click();
  await page.locator("input[name=email]").fill(account.email);
  await page.getByRole("button", { name: "Send reset link" }).click();
  await expect(page.getByRole("status")).toContainText(
    "you will receive a reset link",
  );
  await shot(page, "login-forgot-mobile", { width: 390, height: 844 });
  await page.goto(
    base + "/auth/password/recover?code=fixture-valid-reset-code",
  );
  await expect(page).toHaveURL(base + "/reset-password");
  await page.locator("input[name=password]").fill("fixture-new-password");
  await page.locator("input[name=confirm]").fill("fixture-new-password");
  await page.getByRole("button", { name: "Save new password" }).click();
  await expect(page.getByText("Password updated.")).toBeVisible();
  console.log(
    "Password visibility, forgot form and isolated PKCE reset passed against mock Supabase.",
  );

  await signIn(testing, base);
  await page.setViewportSize(defaultSize);
  await page.goto(base + "/partners");
  await expect(page.getByRole("button", { name: "Copy profile link" })).toBeVisible();
  await page.getByRole("button", { name: "Copy profile link" }).click();
  const incognito = await browser.newContext();
  const sharedPage = await incognito.newPage();
  await sharedPage.goto(await page.evaluate(() => navigator.clipboard.readText()));
  await expect(sharedPage.getByRole("heading", { name: "Test Admin" })).toBeVisible();
  await expect(sharedPage.getByRole("link", { name: "Sign in to connect" })).toBeVisible();
  await page.getByRole("navigation", { name: "Collaboration" }).getByRole("link", { name: "Teams" }).click();
  await expect(page.getByRole("button", { name: "Invite team member" })).toBeVisible();

  const updated = (action) => testing.request.post(base + "/api/request-shares", {
    headers: { origin: base }, data: { requestId, action },
  });
  await page.goto(base + "/requests?partner=" + workspaceId + "&view=sent");
  await page.getByRole("button", { name: "More actions for request #1" }).click();
  await page.getByRole("menuitem", { name: "Share request" }).click();
  await page.getByRole("button", { name: "Create and copy view link" }).click();
  await expect(page.getByRole("textbox", { name: "Read-only view link" })).toBeVisible();
  const sharedPath = new URL(await page.getByRole("textbox", { name: "Read-only view link" }).inputValue()).pathname;
  const preview = await sharedPage.goto(base + sharedPath);
  assert.equal(preview.status(), 200);
  assert.match(preview.headers()["cache-control"], /no-store/);
  await expect(sharedPage.getByRole("heading", { name: "Request #1" })).toBeVisible();
  await expect(sharedPage.getByText("editorial guide", { exact: true })).toBeVisible();
  await expect(sharedPage.getByRole("link", { name: "Open in Collabio" })).toHaveCount(0);
  await page.goto(base + sharedPath);
  await expect(page.getByRole("link", { name: "Open in Collabio" })).toHaveAttribute("href", /view=sent/);
  const revokedShare = await updated("revoke");
  assert.equal(revokedShare.status(), 200, await revokedShare.text());
  assert.equal((await sharedPage.goto(base + sharedPath)).status(), 404);
  await incognito.close();
  console.log("Partners and Teams tabs, personal URL, anonymous preview, participant link and revocation passed.");

  await page.goto(base + "/ai-request-creator");
  await expect(page.getByText(/uses left this month/)).toContainText(
    "Mock mode",
  );
  await page
    .getByLabel("Blog/article URL")
    .fill("https://publisher.example/article");
  await page
    .getByLabel("Anchor text", { exact: true })
    .fill("editorial reference");
  await page
    .getByLabel("Target link", { exact: true })
    .fill("https://example.com/resources");
  await page
    .getByRole("button", { name: "Generate request", exact: true })
    .click();
  await expect(page.getByText("Choose a variation")).toBeVisible();
  await expect(page.getByRole("radio")).toHaveCount(3);
  await expect(page.locator("mark").first()).toHaveText("editorial reference");
  await shot(page, "ai-mock-desktop");
  await shot(page, "ai-mock-mobile", { width: 390, height: 844 });
  await page.getByLabel("Partner", { exact: true }).selectOption(workspaceId);
  await page.getByRole("button", { name: "Share to partner" }).click();
  const drawer = page.getByRole("dialog", { name: "New request" });
  await expect(drawer).toContainText("Pre-filled from AI draft");
  await expect(drawer.locator("[name=placementPageUrl]")).toHaveValue(
    "https://publisher.example/article",
  );
  await expect(drawer.locator("[name=anchorText]")).toHaveValue(
    "editorial reference",
  );
  await expect(drawer.locator("[name=targetLink]")).toHaveValue(
    "https://example.com/resources",
  );
  await expect(drawer.locator("[name=originalContent]")).not.toHaveValue("");
  await expect(drawer.locator("[name=editedContent]")).toHaveValue(
    /editorial reference/,
  );
  await expect(page).not.toHaveURL(/draft=/);
  await shot(page, "draft-prefill-mobile", { width: 390, height: 844 });
  await shot(page, "draft-prefill-desktop");
  await drawer
    .getByRole("button", { name: "Create request", exact: true })
    .click();
  await expect(
    drawer.getByText("Request created", { exact: true }),
  ).toBeVisible();
  const recent = (
    await (await testing.request.get(base + "/api/ai/drafts")).json()
  ).drafts;
  await expect
    .poll(
      async () =>
        (
          await (
            await testing.request.get(base + "/api/ai/drafts/" + recent[0].id)
          ).json()
        ).status,
    )
    .toBe("used");
  await page.keyboard.press("Escape");
  await expect(drawer).not.toBeVisible();

  const tokenReply = await testing.request.post(base + "/api/extension/token", {
    headers: { origin: base },
    data: { label: "QA browser" },
  });
  assert.equal(tokenReply.status(), 201, await tokenReply.text());
  const { token } = await tokenReply.json();
  const bearer = { Authorization: "Bearer " + token };
  assert.equal(
    (await fetch(base + "/api/ai/status", { headers: bearer })).status,
    200,
  );
  const list = await (
    await testing.request.get(base + "/api/extension/token")
  ).json();
  assert.equal(
    list.tokens.some((item) => JSON.stringify(item).includes(token)),
    false,
  );
  assert.equal(
    (
      await testing.request.delete(
        base + "/api/extension/token?id=" + list.tokens[0].id,
        { headers: { origin: base } },
      )
    ).status(),
    200,
  );
  assert.equal(
    (await fetch(base + "/api/ai/status", { headers: bearer })).status,
    401,
  );
  console.log(
    "AI mock route, token create/use/revoke, five-field draft prefill, and manual create passed.",
  );

  await page.goto(base + "/requests?partner=" + workspaceId);
  await page.locator("body").click({ position: { x: 750, y: 350 } });
  await page.keyboard.press("Control+k");
  await expect(page.getByRole("combobox", { name: /Search/ })).toBeFocused();
  await page
    .getByRole("combobox", { name: /Search/ })
    .fill("AI Request Creator");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/ai-request-creator/);
  await page.goto(base + "/requests?partner=" + workspaceId);
  await page.locator("body").click({ position: { x: 800, y: 120 } });
  await page.keyboard.press("Shift+?");
  await expect(
    page.getByRole("dialog", { name: "Keyboard shortcuts" }),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  const search = page.getByRole("searchbox", {
    name: "Search requests",
    exact: true,
  });
  await search.fill("");
  await search.press("n");
  await expect(drawer).not.toBeVisible();
  await search.fill("");
  await search.blur();
  await page.keyboard.press("n");
  await expect(drawer).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(drawer).not.toBeVisible();
  console.log(
    "Ctrl+K navigation, shortcut help, typing guard and New Request shortcut passed.",
  );

  const openReject = async () => {
    await page
      .getByRole("button", { name: /Change request status/ })
      .first()
      .click();
    await page.getByRole("menuitem", { name: "Rejected" }).click();
    await expect(
      page.getByRole("dialog", { name: "Reject request" }),
    ).toBeVisible();
  };
  await openReject();
  let dialog = page.getByRole("dialog", { name: "Reject request" });
  await dialog.getByLabel("Reason").fill("needs another placement");
  await page.evaluate((id) => {
    window.dispatchEvent(
      new CustomEvent("collabio:request-updated", {
        detail: {
          id,
          status: "new_request",
          updated_at: new Date().toISOString(),
        },
      }),
    );
  }, requestId);
  await expect(dialog.getByLabel("Reason")).toHaveValue(
    "needs another placement",
  );
  await expect(page.getByRole("dialog")).toHaveCount(1);
  await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(dialog).not.toBeVisible();
  await expect(
    page.getByRole("button", { name: /Change request status: new request/i }),
  ).toBeVisible();
  await openReject();
  dialog = page.getByRole("dialog", { name: "Reject request" });
  await dialog.getByLabel("Reason").fill("This sample is a duplicate");
  await dialog
    .getByRole("button", { name: "Reject request", exact: true })
    .click();
  await expect(dialog).not.toBeVisible();
  await expect(
    page.getByRole("button", { name: /Change request status: rejected/i }),
  ).toBeVisible();
  console.log(
    "Reject typing, simulated realtime event, cancel and submit passed.",
  );
  await page.request.patch(base + "/api/requests", {
    data: { id: requestId, status: "new_request" },
  });
  await page.reload();
  await page
    .getByRole("button", { name: /Change request status/ })
    .first()
    .click();
  await page.getByRole("menuitem", { name: "Reviewing" }).click();
  await expect(page.getByRole("button", { name: "Undo" })).toBeVisible();
  await page.getByText("Link health legend", { exact: true }).click();
  await shot(page, "requests-undo-desktop");
  await shot(page, "requests-undo-mobile", { width: 390, height: 844 });
  await page.setViewportSize(defaultSize);
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(
    page.getByRole("button", { name: /Change request status: new request/i }),
  ).toBeVisible();
  const side = page.getByRole("complementary", { name: "Sidebar" });
  const edge = side.getByRole("separator");
  const rect = await edge.boundingBox();
  await page.mouse.move(rect.x + rect.width / 2, rect.y + 200);
  await page.mouse.down();
  await page.mouse.move(rect.x + rect.width / 2 + 49, rect.y + 200, {
    steps: 8,
  });
  await page.mouse.up();
  const width = (await side.boundingBox()).width;
  await page.reload();
  assert.equal((await side.boundingBox()).width, width);
  const wider = await edge.boundingBox();
  await page.mouse.move(wider.x + 3, wider.y + 200);
  await page.mouse.down();
  await page.mouse.move(600, wider.y + 200);
  await page.mouse.up();
  assert.equal((await side.boundingBox()).width, 360);
  const lastEdge = await edge.boundingBox();
  await page.mouse.move(lastEdge.x + 3, lastEdge.y + 200);
  await page.mouse.down();
  await page.mouse.move(100, lastEdge.y + 200);
  await page.mouse.up();
  assert.equal((await side.boundingBox()).width, 64);
  await page.getByRole("button", { name: "Expand sidebar" }).click();
  await expect.poll(async () => (await side.boundingBox()).width).toBe(360);
  for (const size of [375, 768, 1440]) {
    await page.setViewportSize({ width: size, height: 870 });
    const overflowing = await page.evaluate(
      () => document.documentElement.scrollWidth > innerWidth,
    );
    assert.equal(overflowing, false, `Header overflow at ${size}`);
  }
  console.log(
    "Undo toast and rollback, sidebar resize persistence/max, and page widths passed.",
  );
  await shot(page, "requests-mobile", { width: 390, height: 844 });

  await page.goto(base + "/dashboard");
  await expect(
    page.getByRole("heading", { name: "Today", exact: true }),
  ).toBeVisible();
  await shot(page, "dashboard-today-desktop");
  await shot(page, "dashboard-today-mobile", { width: 390, height: 844 });

  const noKey = "http://127.0.0.1:3001";
  await signIn(testing, noKey);
  await page.goto(noKey + "/ai-request-creator");
  await expect(page.getByText(/API key not set yet/)).toBeVisible();
  await shot(page, "ai-no-key-desktop");
  await shot(page, "ai-no-key-mobile", { width: 390, height: 844 });

  for (const route of ["reminders", "link-checks", "workflow"]) {
    const url = base + "/api/cron/" + route;
    assert.equal((await fetch(url)).status, 401);
    for (let i = 0; i < 2; i++) {
      const response = await fetch(url, {
        headers: { authorization: "Bearer collabio-local-cron" },
      });
      assert.equal(response.status, 200, await response.text());
    }
  }
  console.log(
    "Unauthenticated scheduler calls rejected; authenticated calls repeat successfully with mock data.",
  );
} finally {
  await browser.close();
}
