import { z } from "zod";
import {
  buildAIRequest,
  providerSchema,
  webUrl,
  anchorText,
} from "@/lib/ai-request-format";
import {
  aiAccess,
  aiConfig,
  AIError,
  aiError,
  aiJson,
} from "@/server/ai-access";
import {
  generateAIRequest,
  providerStatus,
  modelFor,
  mockArticle,
} from "@/server/ai-request";
import { fetchArticleText, safePageUrl } from "@/server/link-inspection";
import { limited } from "@/server/workflow-access";

export const maxDuration = 60;
const input = z.object({
  pageUrl: webUrl,
  anchor: anchorText,
  targetLink: webUrl,
  articleText: z.string().trim().min(55).max(15000).optional(),
  provider: providerSchema.optional(),
  source: z.enum(["tool", "extension"]).optional(),
});

export async function POST(request: Request) {
  try {
    const { db, userId, source } = await aiAccess(request);
    const parsed = input.safeParse(await request.json().catch(() => null));
    if (!parsed.success)
      throw new AIError(
        400,
        "invalid_input",
        "Check the article URL, anchor, target link and optional article text.",
      );
    const draft = parsed.data;
    try {
      safePageUrl(draft.pageUrl);
      safePageUrl(draft.targetLink);
    } catch {
      throw new AIError(400, "invalid_url", "Use public website URLs.");
    }
    if (await limited(db, `ai-generate:${userId}`, 60, 6))
      throw new AIError(
        429,
        "rate_limited",
        "Wait a minute before generating again.",
      );
    const config = await aiConfig(db);
    if (!config.enabled)
      throw new AIError(
        403,
        "ai_disabled",
        "AI Request Creator is switched off.",
      );
    const ready = providerStatus();
    const choice = draft.provider ?? config.defaultProvider;
    const provider =
      process.env.AI_PROVIDER === "mock" ||
      (!ready[choice] && !draft.provider && ready.mock)
        ? "mock"
        : choice;
    if (!ready[provider])
      throw new AIError(
        503,
        "ai_not_configured",
        "API key not set yet. In Vercel Project Settings → Environment Variables add OPENAI_API_KEY or ANTHROPIC_API_KEY. Set AI_PROVIDER=mock for a demo.",
      );
    const article =
      draft.articleText?.slice(0, 12000) ??
      (provider === "mock"
        ? mockArticle
        : await fetchArticleText(draft.pageUrl).catch(() => null));
    if (!article)
      throw new AIError(
        422,
        "article_unavailable",
        "We couldn't read the article. Paste the article text and try again.",
      );
    const reserve = await db.rpc("collabio_reserve_ai_use", {
      p_user: userId,
      p_provider: provider,
      p_model: modelFor(provider),
    });
    if (reserve.error) throw reserve.error;
    if (!reserve.data)
      throw new AIError(
        429,
        "monthly_cap",
        "The monthly AI allowance is reached or generation was switched off.",
      );
    const generated = await generateAIRequest(
      provider,
      draft,
      article,
      config.customInstructions,
    ).catch(() => null);
    if (!generated)
      throw new AIError(
        502,
        "generation_failed",
        "The AI did not return a valid draft in time. Try again with a shorter passage.",
      );
    const {
      result,
      model,
      input: inputTokens,
      output: outputTokens,
    } = generated;
    const texts = result.variations.map((_, index) =>
      buildAIRequest(draft, result, index),
    );
    const saved = await db
      .from("ai_request_drafts")
      .insert({
        user_id: userId,
        source,
        page_url: draft.pageUrl,
        anchor_text: draft.anchor,
        target_link: draft.targetLink,
        provider,
        model,
        result,
        formatted_text: texts[0],
      })
      .select("id")
      .single();
    if (saved.error) throw saved.error;
    await db
      .from("ai_usage")
      .update({ input_tokens: inputTokens, output_tokens: outputTokens })
      .eq("id", reserve.data);
    return aiJson({ id: saved.data.id, result, texts, provider });
  } catch (error) {
    return aiError(error);
  }
}
