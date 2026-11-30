import { createHash, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { getWorkspaceAccess } from "@/server/auth";
import { createAdminClient } from "@/lib/supabase/admin";

export type Database = ReturnType<typeof createAdminClient>;

export function jsonError(error: string, status: number) {
  return NextResponse.json({ error }, { status });
}

export async function workflowSession() {
  const access = await getWorkspaceAccess();
  if (access.state !== "active") return null;
  return { ...access, db: createAdminClient() };
}

export async function limited(
  db: Database,
  key: string,
  seconds: number,
  max: number,
) {
  const { data, error } = await db.rpc("collabio_rate_limit", {
    p_key: createHash("sha256").update(key).digest("hex"),
    p_seconds: seconds,
    p_limit: max,
  });
  if (error) throw error;
  return !data;
}

export function cronAccess(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return jsonError("Scheduler is not configured.", 503);
  const hash = (value: string) => createHash("sha256").update(value).digest();
  const header = request.headers.get("authorization") ?? "";
  if (!timingSafeEqual(hash(header), hash(`Bearer ${secret}`))) {
    return jsonError("Unauthorized.", 401);
  }
  return null;
}

export function errorCode(error: unknown) {
  return error &&
    typeof error === "object" &&
    "code" in error &&
    typeof error.code === "string" &&
    /^[a-z0-9_]{1,25}$/i.test(error.code)
    ? error.code
    : "unexpected";
}
