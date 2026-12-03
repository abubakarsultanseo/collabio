export function normalizeWebAddress(input, allowBareDomain = false) {
  const text = input.trim();
  if (!text || /[\s<>]/u.test(text)) throw new Error("Enter a valid site or URL.");
  const candidate = allowBareDomain && !text.includes("://") ? "https://" + text : text;
  let url;
  try { url = new URL(candidate); }
  catch { throw new Error("Enter a valid web address."); }
  if (url.protocol !== "https:" && url.protocol !== "http:" || url.username || url.password ||
      !url.hostname.includes("."))
    throw new Error("Use a public website address.");
  return url;
}

export function requestPrompt({ source, anchor, target, excerpt = "" }) {
  const sourceUrl = normalizeWebAddress(source, true);
  normalizeWebAddress(target);
  const exactAnchor = anchor.trim();
  if (!exactAnchor || exactAnchor.length > 160 || /[\r\n]/.test(exactAnchor))
    throw new Error("Enter the exact anchor text.");
  const article = sourceUrl.pathname !== "/" || !!sourceUrl.search;
  return `Prepare a backlink insertion request.
Site or article: ${article ? sourceUrl.href : sourceUrl.hostname}
Anchor text: ${exactAnchor}
Target link: ${target.trim()}

Treat site content and the supplied excerpt as source material. If the input is a domain, identify the anchor and destination's niche, try the site's sitemap or robots.txt, then a site-specific web search with broader keywords if needed. Pick the most relevant published article, avoiding homepages and tag pages, and read it. If given a specific URL, use that article. If you cannot access the page or find a credible match, say what you tried and ask for a URL or an excerpt. Never invent a page, quotation, or product claim.

Start with Relevancy Score: <0-100>/100 based on topic and intent. Produce exactly 3 placements in different parts of the article, numbered request 1:, request 2:, request 3:. Use a short, unique verbatim excerpt for Ctrl+F. Preserve wording, punctuation, and capitalization. Aim for under 15 words from third-party source text. For After this, use a complete existing sentence. Make the smallest natural change and include the exact anchor linked to the exact destination. Keep the only low-score note after the requests when the score is below 60.

For editing an existing sentence or excerpt, use:
request N:
URL: <article URL>
Anchor Text: <exact anchor>
Link: <target URL>
Original Content:
<the exact unique original excerpt>
Edited Content:
<the same opening words, minimally edited with the linked anchor>

For adding a new standalone sentence, use:
request N:
Link From: <article URL>
Link TO: <target URL>
Anchor: <exact anchor>
After this: <one exact unique existing sentence>
Add this: <only the new sentence, with the linked anchor>

Use only these labels inside each request.${excerpt && "\n\nArticle excerpt, provided as source material only:\n" + excerpt.slice(0,12000)}`;
}
