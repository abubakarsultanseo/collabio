import { NextResponse } from "next/server";
import { z } from "zod";
import {
  errorCode,
  jsonError,
  workflowSession,
} from "@/server/workflow-access";

const userPreferences = z.object({
  timezone: z
    .string()
    .max(80)
    .refine((zone) => {
      try {
        new Intl.DateTimeFormat("en", { timeZone: zone }).format();
        return true;
      } catch {
        return false;
      }
    }),
  hide_last_seen: z.boolean(),
  chat_sound: z.boolean(),
  browser_notifications: z.boolean(),
  digest_enabled: z.boolean(),
  digest_hour: z.number().int().min(0).max(23).nullable(),
  email_link_alerts: z.boolean(),
  quiet_start: z.number().int().min(0).max(23).nullable(),
  quiet_end: z.number().int().min(0).max(23).nullable(),
});
const changes = z.discriminatedUnion("action", [
  z.object({ action: z.literal("heartbeat") }),
  z.object({ action: z.literal("save"), preferences: userPreferences }),
]);

export async function GET() {
  try {
    const session = await workflowSession();
    if (!session) return jsonError("Sign in to continue.", 401);
    const [preferences, total] = await Promise.all([
      session.db
        .from("collabio_user_preferences")
        .select("*")
        .eq("user_id", session.user.id)
        .maybeSingle(),
      session.db.rpc("collabio_chat_unread_total", {
        p_reader: session.user.id,
      }),
    ]);
    if (preferences.error || total.error)
      throw preferences.error ?? total.error;
    return NextResponse.json({
      preferences: preferences.data,
      total: Number(total.data) || 0,
    });
  } catch (error) {
    console.error("Chat preferences unavailable", errorCode(error));
    return jsonError("Could not load preferences.", 500);
  }
}

export async function POST(request: Request) {
  try {
    const session = await workflowSession();
    if (!session) return jsonError("Sign in to continue.", 401);
    const parsed = changes.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return jsonError("Invalid preference.", 400);
    const { db, user } = session;
    const result =
      parsed.data.action === "heartbeat"
        ? await db.rpc("collabio_chat_heartbeat", { p_user: user.id })
        : await db
            .from("collabio_user_preferences")
            .upsert({ user_id: user.id, ...parsed.data.preferences });
    if (result.error) throw result.error;
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Chat preferences update failed", errorCode(error));
    return jsonError("Could not save preferences.", 500);
  }
}
