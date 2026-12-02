import { NextResponse } from "next/server";
import { z } from "zod";
import { defaultPushPreferences } from "@/lib/push-preferences";
import { isSameOrigin } from "@/server/google-sign-in";
import { jsonError, limited, workflowSession } from "@/server/workflow-access";
import { pushConfig, validPushEndpoint } from "@/server/web-push";

const options = { headers: { "Cache-Control": "private, no-store" } };
const endpoint = z.string().max(2048).refine(validPushEndpoint);
const time = z
  .string()
  .regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/)
  .or(z.literal(""));
const input = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("subscribe"),
    endpoint,
    keys: z.object({
      p256dh: z.string().regex(/^[A-Za-z0-9_-]{87}$/),
      auth: z.string().regex(/^[A-Za-z0-9_-]{22}$/),
    }),
  }),
  z.object({ action: z.literal("unsubscribe"), endpoint }),
  z.object({
    action: z.literal("settings"),
    new_request: z.boolean(),
    status_change: z.boolean(),
    chat_message: z.boolean(),
    quiet_start: time,
    quiet_end: time,
  }),
]);

export async function GET() {
  try {
    const session = await workflowSession();
    if (!session) return jsonError("Sign in to continue.", 401);
    const config = pushConfig();
    if (!config) return NextResponse.json({ publicKey: null }, options);
    const [preferences, timeZone] = await Promise.all([
      session.db
        .from("push_preferences")
        .select("*")
        .eq("user_id", session.user.id)
        .maybeSingle(),
      session.db
        .from("collabio_user_preferences")
        .select("timezone")
        .eq("user_id", session.user.id)
        .maybeSingle(),
    ]);
    if (preferences.error || timeZone.error) throw new Error("push_settings");
    return NextResponse.json(
      {
        publicKey: config.publicKey,
        timezone: timeZone.data?.timezone ?? "Asia/Karachi",
        preferences: {
          ...defaultPushPreferences,
          ...preferences.data,
          quiet_start: preferences.data?.quiet_start?.slice(0, 5) ?? "",
          quiet_end: preferences.data?.quiet_end?.slice(0, 5) ?? "",
        },
      },
      options,
    );
  } catch {
    return jsonError("Could not load device notifications.", 503);
  }
}

export async function POST(request: Request) {
  if (!isSameOrigin(request))
    return jsonError("Open your Collabio Profile and try again.", 403);
  const parsed = input.safeParse(await request.json().catch(() => null));
  if (!parsed.success)
    return jsonError("Check your device notification settings.", 400);
  try {
    const session = await workflowSession();
    if (!session) return jsonError("Sign in to continue.", 401);
    const { db, user } = session;
    if (await limited(db, "push:" + user.id, 300, 25))
      return jsonError("Wait before updating this device again.", 429);
    const data = parsed.data;
    if (data.action === "subscribe") {
      if (!pushConfig())
        return jsonError("Device notifications are not configured.", 503);
      const existing = await db
        .from("push_subscriptions")
        .select("id,user_id")
        .eq("endpoint", data.endpoint)
        .maybeSingle();
      if (existing.error) throw existing.error;
      if (existing.data && existing.data.user_id !== user.id)
        return jsonError(
          "Turn off the old Collabio subscription in this browser first.",
          409,
        );
      const updated = {
        ...data.keys,
        user_agent: request.headers.get("user-agent")?.slice(0, 300) ?? null,
      };
      const result = existing.data
        ? await db
            .from("push_subscriptions")
            .update(updated)
            .eq("id", existing.data.id)
            .eq("user_id", user.id)
        : await db
            .from("push_subscriptions")
            .insert({ user_id: user.id, endpoint: data.endpoint, ...updated });
      if (result.error) throw result.error;
    } else if (data.action === "unsubscribe") {
      const result = await db
        .from("push_subscriptions")
        .delete()
        .eq("endpoint", data.endpoint)
        .eq("user_id", user.id);
      if (result.error) throw result.error;
    } else {
      if (Boolean(data.quiet_start) !== Boolean(data.quiet_end))
        return jsonError("Set both quiet hours, or leave both empty.", 400);
      const result = await db.from("push_preferences").upsert({
        user_id: user.id,
        new_request: data.new_request,
        status_change: data.status_change,
        chat_message: data.chat_message,
        quiet_start: data.quiet_start || null,
        quiet_end: data.quiet_end || null,
      });
      if (result.error) throw result.error;
    }
    return NextResponse.json({ saved: true }, options);
  } catch {
    return jsonError("Could not update device notifications.", 503);
  }
}
