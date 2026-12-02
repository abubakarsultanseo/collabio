import { createHash, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { providerSchema } from "@/lib/ai-request-format";
import {
  limited,
  workflowSession,
  type Database,
} from "@/server/workflow-access";
import { isSameOrigin } from "@/server/google-sign-in";

export function hashExtensionToken(value: string) {
  return createHash("sha256").update(value).digest("hex");
}

export function validExtensionHash(candidate: string, expected: string) {
  return (
    /^[a-f0-9]{64}$/.test(expected) &&
    timingSafeEqual(
      Buffer.from(hashExtensionToken(candidate), "hex"),
      Buffer.from(expected, "hex"),
    )
  );
}

type Access = { db: Database; userId: string; source: "tool" | "extension" };
export class AIError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
  }
}
export function aiJson(value: unknown, status = 200) {
  return NextResponse.json(value, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });
}
export function aiError(error: unknown) {
  return error instanceof AIError
    ? aiJson({ code: error.code, error: error.message }, error.status)
    : aiJson(
        {
          code: "unavailable",
          error: "The request could not be completed. Try again.",
        },
        503,
      );
}

export async function aiAccess(
  request: Request,
  allowToken = true,
): Promise<Access> {
  const authorization = request.headers.get("authorization");
  if (authorization) {
    const match = /^Bearer ([A-Za-z0-9_-]{43})$/.exec(authorization);
    if (!allowToken || !match)
      throw new AIError(
        401,
        "invalid_token",
        "Extension token is invalid or revoked.",
      );
    const token = match[1];
    const db = createAdminClient();
    const hashed = hashExtensionToken(token);
    const { data, error } = await db
      .from("extension_tokens")
      .select("id,user_id,token_hash")
      .eq("token_hash", hashed)
      .is("revoked_at", null)
      .maybeSingle();
    if (error) throw error;
    if (!data || !validExtensionHash(token, data.token_hash))
      throw new AIError(
        401,
        "invalid_token",
        "Extension token is invalid or revoked.",
      );
    const profile = await db
      .from("profiles")
      .select("id")
      .eq("id", data.user_id)
      .eq("role", "admin")
      .eq("account_status", "active")
      .is("deleted_at", null)
      .maybeSingle();
    if (profile.error) throw profile.error;
    if (!profile.data)
      throw new AIError(
        401,
        "invalid_token",
        "Extension token is invalid or revoked.",
      );
    const touched = await db
      .from("extension_tokens")
      .update({ last_used_at: new Date().toISOString() })
      .eq("id", data.id)
      .is("revoked_at", null)
      .select("id");
    if (touched.error) throw touched.error;
    if (!touched.data?.length)
      throw new AIError(
        401,
        "invalid_token",
        "Extension token is invalid or revoked.",
      );
    if (await limited(db, "ai-access:" + data.user_id, 60, 180))
      throw new AIError(429, "rate_limited", "Wait a moment and try again.");
    return { db, userId: data.user_id, source: "extension" };
  }
  const session = await workflowSession();
  if (!session)
    throw new AIError(401, "session_required", "Sign in to Collabio first.");
  if (session.profile.role !== "admin")
    throw new AIError(403, "admin_only", "Admin access is required.");
  if (request.method !== "GET" && !isSameOrigin(request))
    throw new AIError(403, "origin_denied", "Open Collabio and try again.");
  if (await limited(session.db, "ai-access:" + session.user.id, 60, 180))
    throw new AIError(429, "rate_limited", "Wait a moment and try again.");
  return { db: session.db, userId: session.user.id, source: "tool" };
}

export async function aiConfig(db: Database) {
  const data = await db
    .from("app_settings")
    .select("key,value")
    .in("key", [
      "ai_default_provider",
      "ai_monthly_request_cap",
      "ai_enabled",
      "ai_custom_instructions",
    ]);
  if (data.error) throw data.error;
  const config = Object.fromEntries(
    (data.data ?? []).map((item) => [item.key, item.value]),
  );
  return {
    defaultProvider:
      providerSchema.safeParse(config.ai_default_provider).data ?? "openai",
    monthlyCap:
      typeof config.ai_monthly_request_cap === "number"
        ? config.ai_monthly_request_cap
        : 300,
    enabled: config.ai_enabled !== false,
    customInstructions:
      typeof config.ai_custom_instructions === "string"
        ? config.ai_custom_instructions
        : "",
  };
}

export function monthStartUTC() {
  const now = new Date();
  return new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1),
  ).toISOString();
}

export async function aiPartners(
  db: Database,
  userId: string,
): Promise<{ id: string; name: string; counterpart: string }[]> {
  const { data, error } = await db.rpc("collabio_request_choices", {
    p_viewer: userId,
  });
  if (error) throw error;
  return (data ?? []).map(
    (row: { id: string; name: string; counterpart_name?: string }) => ({
      id: row.id,
      name: row.name,
      counterpart: row.counterpart_name ?? row.name,
    }),
  );
}
