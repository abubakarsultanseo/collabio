import { randomBytes } from "node:crypto";
import { z } from "zod";
import {
  aiAccess,
  aiError,
  aiJson,
  AIError,
  hashExtensionToken,
} from "@/server/ai-access";
import { limited } from "@/server/workflow-access";

export async function GET(request: Request) {
  try {
    const { db, userId } = await aiAccess(request, false);
    const { data, error } = await db
      .from("extension_tokens")
      .select("id,label,created_at,last_used_at,revoked_at")
      .eq("user_id", userId)
      .is("revoked_at", null)
      .order("created_at", { ascending: false })
      .limit(100);
    if (error) throw error;
    return aiJson({ tokens: data ?? [] });
  } catch (error) {
    return aiError(error);
  }
}
export async function POST(request: Request) {
  try {
    const { db, userId } = await aiAccess(request, false);
    const parsed = z
      .object({ label: z.string().trim().min(1).max(80) })
      .safeParse(await request.json().catch(() => null));
    if (!parsed.success)
      throw new AIError(400, "invalid_label", "Enter a label for this device.");
    if (await limited(db, `extension-token:${userId}`, 3600, 5))
      throw new AIError(
        429,
        "rate_limited",
        "Wait before creating another token.",
      );
    const token = randomBytes(32).toString("base64url");
    const { error } = await db
      .from("extension_tokens")
      .insert({
        user_id: userId,
        label: parsed.data.label,
        token_hash: hashExtensionToken(token),
      });
    if (error) throw error;
    return aiJson({ token }, 201);
  } catch (error) {
    return aiError(error);
  }
}
export async function DELETE(request: Request) {
  try {
    const { db, userId } = await aiAccess(request, false);
    const parsed = z
      .string()
      .uuid()
      .safeParse(new URL(request.url).searchParams.get("id"));
    if (!parsed.success)
      throw new AIError(400, "invalid_token", "Choose a token to revoke.");
    const { error } = await db
      .from("extension_tokens")
      .update({ revoked_at: new Date().toISOString() })
      .eq("id", parsed.data)
      .eq("user_id", userId)
      .is("revoked_at", null);
    if (error) throw error;
    return aiJson({ revoked: true });
  } catch (error) {
    return aiError(error);
  }
}
