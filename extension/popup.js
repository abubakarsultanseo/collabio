import { api, baseUrl, production } from "./api.js";
import { normalizeWebAddress, requestPrompt } from "./request-prompt.js";

const byId = (id) => document.getElementById(id);
const options = { openai: "OpenAI", anthropic: "Claude", mock: "Mock mode" };
const config = await chrome.storage.local.get([
  "base",
  "token",
  "provider",
  "lastTarget",
]);
let article;
let draft;
let chosen = 0;
let suggested;
let partners = [];

function captureArticle() {
  const root =
    document.querySelector("article") ||
    document.querySelector("main") ||
    document.body;
  const nodes = root.querySelectorAll("h1,h2,h3,h4,p,blockquote,li");
  const passages = [];
  let length = 0;
  for (const node of nodes) {
    if (node.closest("header,footer,nav,aside,[hidden],[aria-hidden='true']"))
      continue;
    if (node.matches("blockquote,li") && node.querySelector("p")) continue;
    const line = (node.innerText || "").trim();
    if (!line) continue;
    passages.push(line);
    length += line.length;
    if (length >= 12000) break;
  }
  return {
    url: location.href,
    title: document.title,
    selection: (getSelection()?.toString() || "").trim().slice(0, 160),
    text: passages.join("\n\n").slice(0, 12000),
  };
}

function fail(error) {
  const element = byId("error");
  element.textContent =
    error.message === "Failed to fetch"
      ? "Could not reach Collabio. Check the URL and connection in Options."
      : error.message;
  element.hidden = false;
}
function selectOptions(element, items, value) {
  element.replaceChildren(
    ...items.map((item) => {
      const option = new Option(item.label, item.value);
      option.disabled = !!item.disabled;
      return option;
    }),
  );
  if (value) element.value = value;
}

byId("options").addEventListener("click", () =>
  chrome.runtime.openOptionsPage(),
);
byId("tool").addEventListener("click", () =>
  chrome.tabs.create({
    url: baseUrl(config.base || production) + "/ai-request-creator",
  }),
);
byId("target").value = config.lastTarget || "";
function sourceInput() {
  return byId("source").value.trim();
}
function capturedExcerpt(source) {
  return article?.url && new URL(article.url).href === source.href ? article.text : "";
}
async function handoff(destination) {
  byId("error").hidden = true;
  byId("status").textContent = "";
  try {
    const source = normalizeWebAddress(sourceInput(), true);
    if (source.hostname === new URL(baseUrl(config.base || production)).hostname)
      throw new Error("Enter a source article or publisher domain.");
    const target = byId("target").value.trim();
    const prompt = requestPrompt({ source: sourceInput(), anchor: byId("anchor").value, target, excerpt: capturedExcerpt(source) });
    await navigator.clipboard.writeText(prompt);
    await chrome.storage.local.set({ lastTarget: target });
    byId("status").textContent = destination ? "Prompt copied. Paste it in the AI tab." : "Prompt copied.";
    if (destination) await chrome.tabs.create({ url: destination });
  } catch (error) { fail(error); }
}
byId("claude").addEventListener("click", () => void handoff("https://claude.ai/new"));
byId("chatgpt").addEventListener("click", () => void handoff("https://chatgpt.com/"));
byId("copy-prompt").addEventListener("click", () => void handoff());


try {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) throw new Error("Open a blog article and try again.");
  const [injected] = await chrome.scripting.executeScript({
    target: { tabId: tab.id },
    func: captureArticle,
  });
  article = injected.result;
  const host = new URL(article.url).hostname;
  const appHost = new URL(baseUrl(config.base || production)).hostname;
  if (host === appHost || ["collabio.online", "www.collabio.online"].includes(host)) {
    article = null;
  } else {
    byId("source").value = article.url;
  }
  const { context } = await chrome.storage.session.get("context");
  if (context?.tab === tab.id) await chrome.storage.session.remove("context");
  await chrome.action.setBadgeText({ tabId: tab.id, text: "" });
  byId("site").textContent = article?.title || "Choose a publisher";
  byId("anchor").value =
    context?.tab === tab.id &&
    Date.now() - context.time < 60000 &&
    context.anchor
      ? context.anchor
      : article?.selection ?? "";
  if (!config.token) throw new Error("Add a device token in Options to use the Collabio API.");
  const [status, history, memberships] = await Promise.all([
    api(config, "/api/ai/status"),
    api(config, "/api/extension/domain?host=" + encodeURIComponent(host)).catch(
      () => null,
    ),
    api(config, "/api/extension/partners").catch(() => null),
  ]);
  suggested = history?.suggestedPartnership;
  partners = memberships?.partners || [];
  const last = history?.history?.[0];
  byId("history").textContent = last
    ? "Used with " +
      last.partner +
      " · " +
      last.status.replaceAll("_", " ") +
      " · " +
      new Date(last.date).toLocaleDateString()
    : history
      ? "New domain"
      : "Domain history unavailable";
  const defaultProvider = [
    config.provider,
    status.defaultProvider,
    ...Object.keys(options),
  ].find((provider) => status.providers[provider]);
  selectOptions(
    byId("provider"),
    Object.entries(options).map(([value, label]) => ({
      value,
      label,
      disabled: !status.providers[value],
    })),
    defaultProvider,
  );
  if (!defaultProvider)
    throw new Error(
      "API key not set yet. Add OPENAI_API_KEY or ANTHROPIC_API_KEY in Vercel, or set AI_PROVIDER=mock.",
    );
  if (!status.enabled) throw new Error("AI Request Creator is switched off.");
  if (!status.remainingThisMonth)
    throw new Error("The monthly AI allowance is reached.");
  byId("generate-button").disabled = false;
} catch (error) {
  byId("site").textContent = article?.title || "Choose a publisher";
  byId("api-status").textContent = error.message;
}

function renderResult() {
  const result = draft.result;
  byId("score").textContent =
    "Relevancy · " +
    result.relevancy_score +
    " — " +
    (result.relevancy_score >= 70
      ? "Good fit"
      : result.relevancy_score >= 45
        ? "Possible fit"
        : "Low fit");
  byId("description").textContent =
    result.relevancy_reason + " Placement: " + result.placement.section;
  const variationGroup = byId("variations");
  variationGroup.querySelectorAll("label").forEach((node) => node.remove());
  result.variations.forEach((variation, i) => {
    const label = document.createElement("label");
    const radio = document.createElement("input");
    radio.type = "radio";
    radio.name = "variation";
    radio.checked = i === chosen;
    radio.addEventListener("change", () => {
      chosen = i;
    });
    const summary = document.createElement("strong");
    summary.textContent = variation.label;
    const original = document.createElement("span");
    original.textContent = "Original: " + variation.original_content;
    const edited = document.createElement("span");
    edited.textContent = "Edited: " + variation.edited_content;
    label.append(radio, summary, original, edited);
    variationGroup.append(label);
  });
  byId("warnings").replaceChildren(
    ...result.warnings.map((value) => {
      const item = document.createElement("li");
      item.textContent = value;
      return item;
    }),
  );
  selectOptions(
    byId("partner"),
    [
      {
        value: "",
        label: partners.length ? "Choose a partner" : "No workspaces available",
      },
      ...partners.map((item) => ({
        value: item.id,
        label: item.counterpart || item.name,
      })),
    ],
    suggested,
  );
  byId("share").disabled = !byId("partner").value;
  byId("result").hidden = false;
}

byId("generate").addEventListener("submit", async (event) => {
  event.preventDefault();
  const button = byId("generate-button");
  button.disabled = true;
  byId("error").hidden = true;
  byId("status").textContent = "Generating…";
  try {
    const targetLink = byId("target").value.trim();
    await chrome.storage.local.set({ lastTarget: targetLink });
    const source = normalizeWebAddress(sourceInput(), true);
    if (source.pathname === "/" && !source.search)
      throw new Error("Use Open in Claude for a domain-only request.");
    const excerpt = capturedExcerpt(source);
    draft = await api(config, "/api/ai/request-draft", "POST", {
      source: "extension",
      pageUrl: source.href,
      anchor: byId("anchor").value.trim(),
      targetLink,
      articleText: excerpt.length >= 55 ? excerpt : undefined,
      provider: byId("provider").value,
    });
    chosen = 0;
    renderResult();
    byId("status").textContent = "Draft ready.";
  } catch (error) {
    byId("status").textContent = "";
    fail(error);
  } finally {
    button.disabled = false;
  }
});

byId("partner").addEventListener("change", (event) => {
  byId("share").disabled = !event.target.value;
});
byId("copy").addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(draft.texts[chosen]);
    byId("status").textContent = "Request copied.";
  } catch (error) {
    fail(error);
  }
});
byId("share").addEventListener("click", async () => {
  const partner = byId("partner").value;
  if (!partner) return;
  byId("share").disabled = true;
  try {
    await api(config, "/api/ai/drafts/" + draft.id, "PATCH", {
      chosenIndex: chosen,
      partnershipId: partner,
    });
    const query = new URLSearchParams({ partner, draft: draft.id });
    await chrome.tabs.create({
      url: baseUrl(config.base || production) + "/requests?" + query,
    });
  } catch (error) {
    fail(error);
  } finally {
    byId("share").disabled = false;
  }
});
