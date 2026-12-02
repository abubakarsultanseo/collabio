import { z } from "zod";
import { providerSchema } from "@/lib/ai-request-format";
import { aiAccess, AIError, aiError, aiJson } from "@/server/ai-access";

export async function POST(request: Request) {
  try {
    const { db, userId } = await aiAccess(request, false);
    const parsed = z
      .object({
        defaultProvider: providerSchema,
        monthlyCap: z.number().int().min(1).max(10000),
        enabled: z.boolean(),
        customInstructions: z.string().trim().max(3000),
      })
      .safeParse(await request.json().catch(() => null));
    if (!parsed.success)
      throw new AIError(
        400,
        "invalid_settings",
        "Check the AI settings and try again.",
      );
    const { defaultProvider, monthlyCap, enabled, customInstructions } =
      parsed.data;
    const { error } = await db.from("app_settings").upsert(
      Object.entries({
        ai_default_provider: defaultProvider,
        ai_monthly_request_cap: monthlyCap,
        ai_enabled: enabled,
        ai_custom_instructions: customInstructions,
      }).map(([key, value]) => ({
        key,
        value,
        updated_by: userId,
        updated_at: new Date().toISOString(),
      })),
    );
    if (error) throw error;
    return aiJson({ saved: true });
  } catch (error) {
    return aiError(error);
  }
}
