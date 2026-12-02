import { sendNotification } from "web-push";
import { quietNow, type PushPreferences } from "@/lib/push-preferences";
import type { Database } from "@/server/workflow-access";

export function pushConfig() {
  const publicKey = process.env.VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  const subject = process.env.VAPID_SUBJECT;
  return publicKey &&
    privateKey &&
    subject &&
    /^[A-Za-z0-9_-]{87}$/.test(publicKey) &&
    /^[A-Za-z0-9_-]{43}$/.test(privateKey) &&
    /^(mailto:[^\s@]+@[^\s@]+|https:\/\/[^\s]+)$/.test(subject)
    ? { publicKey, privateKey, subject }
    : null;
}

export function validPushEndpoint(value: string) {
  try {
    const url = new URL(value);
    const host = url.hostname;
    return (
      url.protocol === "https:" &&
      !url.username &&
      !url.password &&
      !url.port &&
      !url.hash &&
      (host === "fcm.googleapis.com" ||
        host === "updates.push.services.mozilla.com" ||
        host.endsWith(".push.apple.com") ||
        host === "web.push.apple.com" ||
        host.endsWith(".notify.windows.com"))
    );
  } catch {
    return false;
  }
}

const titles = {
  new_request: "New Collabio request",
  status_change: "A Collabio request was updated",
  chat_message: "New Collabio message",
};
type Job = {
  source: string;
  recipient_id: string;
  event: keyof typeof titles;
  path: string;
  touched_at: string;
};

export async function flushPush(db: Database, source: string | null = null) {
  const vapidDetails = pushConfig();
  if (!vapidDetails) return { processed: 0 };
  const claimed = await db.rpc("collabio_claim_push", { p_source: source });
  if (claimed.error) throw claimed.error;
  let processed = 0;
  await Promise.all(
    ((claimed.data ?? []) as Job[]).map(async (job) => {
      const [profile, prefs, zone, devices] = await Promise.all([
        db
          .from("profiles")
          .select("id")
          .eq("id", job.recipient_id)
          .eq("account_status", "active")
          .is("deleted_at", null)
          .maybeSingle(),
        db
          .from("push_preferences")
          .select("*")
          .eq("user_id", job.recipient_id)
          .maybeSingle(),
        db
          .from("collabio_user_preferences")
          .select("timezone")
          .eq("user_id", job.recipient_id)
          .maybeSingle(),
        db
          .from("push_subscriptions")
          .select("id,endpoint,p256dh,auth")
          .eq("user_id", job.recipient_id)
          .limit(15),
      ]);
      if (profile.error || prefs.error || zone.error || devices.error) return;
      const local = new Intl.DateTimeFormat("en-GB", {
        timeZone: zone.data?.timezone ?? "Asia/Karachi",
        hour: "2-digit",
        minute: "2-digit",
        hourCycle: "h23",
      }).format(new Date());
      const preferences = prefs.data as PushPreferences | null;
      if (
        profile.data &&
        preferences?.[job.event] !== false &&
        !quietNow(
          preferences?.quiet_start?.slice(0, 5) ?? "",
          preferences?.quiet_end?.slice(0, 5) ?? "",
          local,
        )
      ) {
        await Promise.all(
          (devices.data ?? []).map(async (device) => {
            if (!validPushEndpoint(device.endpoint)) return;
            try {
              await sendNotification(
                {
                  endpoint: device.endpoint,
                  keys: { p256dh: device.p256dh, auth: device.auth },
                },
                JSON.stringify({
                  title: titles[job.event],
                  path: job.path,
                  tag: job.source,
                }),
                { vapidDetails, timeout: 5000, TTL: 900 },
              );
              await db
                .from("push_subscriptions")
                .update({ last_used_at: new Date().toISOString() })
                .eq("id", device.id)
                .eq("user_id", job.recipient_id);
            } catch (error) {
              if (
                error &&
                typeof error === "object" &&
                "statusCode" in error &&
                (error.statusCode === 404 || error.statusCode === 410)
              )
                await db
                  .from("push_subscriptions")
                  .delete()
                  .eq("id", device.id)
                  .eq("user_id", job.recipient_id);
            }
          }),
        );
      }
      // A successful browser delivery can never be recalled. Avoid duplicate sends by consuming the event.
      await db
        .from("push_outbox")
        .delete()
        .eq("source", job.source)
        .eq("touched_at", job.touched_at);
      processed++;
    }),
  );
  if (!source)
    await db
      .from("push_outbox")
      .delete()
      .lt("created_at", new Date(Date.now() - 3600000).toISOString());
  return { processed };
}
