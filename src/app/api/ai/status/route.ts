import {
  aiAccess,
  aiConfig,
  aiError,
  aiJson,
  monthStartUTC,
} from "@/server/ai-access";
import { providerStatus } from "@/server/ai-request";

export async function GET(request: Request) {
  try {
    const { db, source } = await aiAccess(request);
    const [config, usage] = await Promise.all([
      aiConfig(db),
      db
        .from("ai_usage")
        .select("id", { head: true, count: "exact" })
        .gte("created_at", monthStartUTC()),
    ]);
    if (usage.error) throw usage.error;
    return aiJson({
      providers: providerStatus(),
      defaultProvider:
        process.env.AI_PROVIDER === "mock" ? "mock" : config.defaultProvider,
      enabled: config.enabled,
      remainingThisMonth: Math.max(0, config.monthlyCap - (usage.count ?? 0)),
      ...(source === "tool"
        ? {
            monthlyCap: config.monthlyCap,
            customInstructions: config.customInstructions,
          }
        : {}),
    });
  } catch (error) {
    return aiError(error);
  }
}
