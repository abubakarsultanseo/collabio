import { z } from "zod";
import { aiResultSchema, buildAIRequest } from "@/lib/ai-request-format";
import {
  aiAccess,
  aiPartners,
  AIError,
  aiError,
  aiJson,
} from "@/server/ai-access";

type Context = { params: Promise<{ id: string }> };
const uuid = z.string().uuid();
const update = z.union([
  z.object({
    chosenIndex: z.number().int().min(0).max(2),
    partnershipId: uuid,
  }),
  z.object({ used: z.literal(true) }),
]);
const absent = () => new AIError(404, "draft_missing", "Draft not found.");
async function load(request: Request, context: Context) {
  const access = await aiAccess(request, request.method !== "DELETE");
  const id = uuid.safeParse((await context.params).id);
  if (!id.success) throw absent();
  const { data, error } = await access.db
    .from("ai_request_drafts")
    .select("*")
    .eq("id", id.data)
    .eq("user_id", access.userId)
    .maybeSingle();
  if (error) throw error;
  if (!data) throw absent();
  const result = aiResultSchema.parse(data.result);
  const texts = result.variations.map((_, i) =>
    buildAIRequest(
      {
        pageUrl: data.page_url,
        anchor: data.anchor_text,
        targetLink: data.target_link,
      },
      result,
      i,
    ),
  );
  return { ...access, draft: data, result, texts };
}
export async function GET(request: Request, context: Context) {
  try {
    const { draft, result, texts } = await load(request, context);
    return aiJson({
      id: draft.id,
      pageUrl: draft.page_url,
      anchor: draft.anchor_text,
      targetLink: draft.target_link,
      result,
      texts,
      formatted_text: texts[draft.chosen_index],
      chosenIndex: draft.chosen_index,
      partnershipId: draft.partnership_id,
      provider: draft.provider,
      status: draft.status,
    });
  } catch (error) {
    return aiError(error);
  }
}
export async function PATCH(request: Request, context: Context) {
  try {
    const { db, draft, source, userId, texts } = await load(request, context);
    const parsed = update.safeParse(await request.json().catch(() => null));
    if (!parsed.success)
      throw new AIError(
        400,
        "invalid_draft",
        "Choose a draft variation and a workspace.",
      );
    let values;
    if ("used" in parsed.data) {
      if (source !== "tool")
        throw new AIError(
          403,
          "session_required",
          "Sign in to mark a draft used.",
        );
      values = { status: "used" };
    } else {
      const { chosenIndex, partnershipId } = parsed.data;
      if (
        !(await aiPartners(db, userId)).some(
          (item) => item.id === partnershipId,
        )
      )
        throw new AIError(404, "workspace_missing", "Workspace not found.");
      values = {
        chosen_index: chosenIndex,
        partnership_id: partnershipId,
        formatted_text: texts[chosenIndex],
      };
    }
    const { error } = await db
      .from("ai_request_drafts")
      .update(values)
      .eq("id", draft.id)
      .eq("user_id", userId);
    if (error) throw error;
    return aiJson({ saved: true });
  } catch (error) {
    return aiError(error);
  }
}
export async function DELETE(request: Request, context: Context) {
  try {
    const { db, userId, draft } = await load(request, context);
    const { error } = await db
      .from("ai_request_drafts")
      .delete()
      .eq("id", draft.id)
      .eq("user_id", userId);
    if (error) throw error;
    return aiJson({ deleted: true });
  } catch (error) {
    return aiError(error);
  }
}
