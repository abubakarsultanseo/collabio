import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import {
  errorCode,
  jsonError,
  workflowSession,
} from "@/server/workflow-access";

const entry = z.object({
  page: z.string().max(3000),
  anchor: z.string().max(500),
  target: z.string().max(3000),
});
const input = z.object({ entries: z.array(entry).min(1).max(50) });

export async function POST(request: Request) {
  try {
    const session = await workflowSession();
    if (!session) return jsonError("Sign in to continue.", 401);
    const parsed = input.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return jsonError("Invalid request fields.", 400);
    const client = await createClient();
    const { data, error } = await client.rpc("collabio_duplicate_batch", {
      entries: parsed.data.entries,
    });
    if (error) throw error;
    return NextResponse.json({ matches: data ?? [] });
  } catch (error) {
    console.error("Duplicate request lookup failed", errorCode(error));
    return jsonError("Could not check duplicates.", 500);
  }
}
