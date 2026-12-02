import { aiAccess, aiError, aiJson } from "@/server/ai-access";

export async function GET(request: Request) {
  try {
    const { db, userId } = await aiAccess(request, false);
    const { data, error } = await db
      .from("ai_request_drafts")
      .select("id,page_url,anchor_text,provider,created_at,status")
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(10);
    if (error) throw error;
    return aiJson({ drafts: data ?? [] });
  } catch (error) {
    return aiError(error);
  }
}
