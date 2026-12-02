import { z } from "zod";

export const providers = ["openai", "anthropic", "mock"] as const;
export type AIProvider = (typeof providers)[number];
export const providerSchema = z.enum(providers);
export const webUrl = z
  .string()
  .trim()
  .max(2048)
  .url()
  .refine((value) => {
    const url = URL.canParse(value) ? new URL(value) : null;
    return Boolean(
      url &&
      ["https:", "http:"].includes(url.protocol) &&
      !url.username &&
      !url.password &&
      !/[\s<>]/u.test(value),
    );
  });
export const anchorText = z
  .string()
  .trim()
  .min(1)
  .max(160)
  .refine((value) => !/[\[\]\\\r\n]/.test(value));
const line = z.string().trim().min(1).max(480);
export const aiResultSchema = z.object({
  relevancy_score: z.number().int().min(0).max(100),
  relevancy_reason: line,
  article_topic: line,
  placement: z.object({ section: line, after_sentence: line }),
  variations: z
    .array(
      z.object({
        label: z.string().trim().min(1).max(80),
        original_content: z.string().trim().min(1).max(2000),
        edited_content: z.string().trim().min(1).max(2600),
        note: z.string().trim().max(500),
      }),
    )
    .length(3),
  warnings: z.array(line).max(8),
});
export type AIResult = z.infer<typeof aiResultSchema>;
export type DraftInput = {
  pageUrl: string;
  anchor: string;
  targetLink: string;
};

export function normalizeArticle(value: string) {
  return value.replace(/\s+/gu, " ").trim();
}

export function readAIResult(
  output: string,
  draft: DraftInput,
  article: string,
) {
  const json = output
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/, "");
  const result = aiResultSchema.parse(JSON.parse(json));
  const exactLink = `[${draft.anchor}](${draft.targetLink})`;
  const source = normalizeArticle(article);
  if (!source.includes(normalizeArticle(result.placement.after_sentence)))
    throw new Error("invalid_placement");
  for (const variation of result.variations) {
    const content = variation.edited_content;
    const tail = content.replace(exactLink, "");
    if (
      !content.includes(exactLink) ||
      tail.includes(exactLink) ||
      /\]\(/.test(tail) ||
      !source.includes(normalizeArticle(variation.original_content))
    )
      throw new Error("invalid_variation");
  }
  return result;
}

export function buildAIRequest(
  draft: DraftInput,
  result: AIResult,
  chosen: number,
) {
  const variation = result.variations[chosen];
  if (!variation) throw new Error("invalid_variation_index");
  return [
    `Page: ${draft.pageUrl}`,
    `Anchor: ${draft.anchor}`,
    `Target Link: ${draft.targetLink}`,
    "Original Content:",
    normalizeArticle(variation.original_content),
    "Edited Content:",
    normalizeArticle(variation.edited_content),
  ].join("\n");
}
