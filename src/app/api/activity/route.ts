import { NextResponse } from "next/server";
import { accessiblePartnershipIds } from "@/server/request-list";
import { jsonError, workflowSession } from "@/server/workflow-access";

export async function GET() {
  try {
    const session = await workflowSession();
    if (!session) return jsonError("An active account is required.", 403);
    const { db, user, profile } = session;
    if (profile.role !== "admin") {
      const { data, error } = await db.from("partner_permissions")
        .select("view_activity_history,view_requests")
        .eq("partner_id", user.id)
        .maybeSingle();
      if (error) throw error;
      if (data?.view_activity_history === false || data?.view_requests === false)
        return jsonError("Activity history access is disabled.", 403);
    }

    const ids = await accessiblePartnershipIds(user.id, profile.role, db);
    if (!ids.length) return NextResponse.json({ activity: [] });

    const fields = "id,request_id,partner_id,actor_id,action_type,previous_value,new_value,created_at";
    const activity = await db.from("request_activity")
      .select(`${fields},requests!inner(partnership_id)`)
      .in("requests.partnership_id", ids)
      .order("created_at", { ascending: false })
      .limit(250);
    if (activity.error) throw activity.error;
    const rows = activity.data ?? [];
    const actors = [...new Set(rows.flatMap((row) => row.actor_id ? [row.actor_id] : []))];
    const people = actors.length
      ? await db.from("profiles").select("id,full_name,email").in("id", actors)
      : { data: [], error: null };
    if (people.error) throw people.error;
    const byId = new Map((people.data ?? []).map((person) => [person.id, person]));
    return NextResponse.json({
      activity: rows.map((row) => ({
        id: row.id,
        request_id: row.request_id,
        partner_id: row.partner_id,
        actor_id: row.actor_id,
        action_type: row.action_type,
        previous_value: row.previous_value,
        new_value: row.new_value,
        created_at: row.created_at,
        actor: byId.get(row.actor_id) ?? null,
      })),
    });
  } catch {
    return jsonError("Could not load activity.", 500);
  }
}
