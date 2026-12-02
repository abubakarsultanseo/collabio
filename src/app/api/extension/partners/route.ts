import { aiAccess, aiError, aiJson, aiPartners } from "@/server/ai-access";

export async function GET(request: Request) {
  try {
    const { db, userId } = await aiAccess(request);
    return aiJson({ partners: await aiPartners(db, userId) });
  } catch (error) {
    return aiError(error);
  }
}
