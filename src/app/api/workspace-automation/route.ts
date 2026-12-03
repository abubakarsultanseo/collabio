import { partnershipScope } from "@/server/partnership-scope";
import { NextResponse } from "next/server";
import { z } from "zod";
import { automationInput } from "@/lib/workspace-automation";
import { isSameOrigin } from "@/server/google-sign-in";
import { automationConfig } from "@/server/workspace-automation";
import { jsonError, limited, workflowSession } from "@/server/workflow-access";

const noStore = { headers: { "Cache-Control": "private, no-store" } };
const overrideInput = z.object({
  partnershipId: z.string().uuid(),
  enabled: z.boolean().nullable(),
});

export async function GET() {
  try {
    const session = await workflowSession();
    if (session?.profile.role !== "admin")
      return jsonError("Admin access required.", 403);
    const { db, user } = session;
    const [settings, partners, overrides] = await Promise.all([
      automationConfig(db),
      db.rpc("collabio_request_choices", { p_viewer: user.id }),
      db
        .from("statement_automation_overrides")
        .select("partnership_id,enabled"),
    ]);
    if (partners.error || overrides.error)
      throw new Error("automation_lookup_failed");
    const visible = new Set((partners.data ?? []).map((pair: { id: string }) => pair.id));
    return NextResponse.json(
      {
        settings,
        partners: partners.data ?? [],
        overrides: (overrides.data ?? []).filter((pair) => visible.has(pair.partnership_id)),
        emailReady: Boolean(process.env.RESEND_API_KEY),
      },
      noStore,
    );
  } catch {
    return jsonError("Could not load automation settings.", 503);
  }
}

export async function POST(request: Request) {
  if (!isSameOrigin(request))
    return jsonError("Open Collabio Settings and try again.", 403);
  try {
    const session = await workflowSession();
    if (session?.profile.role !== "admin")
      return jsonError("Admin access required.", 403);
    const { db, user } = session;
    if (await limited(db, "automation-settings:" + user.id, 60, 20))
      return jsonError("Please wait before trying again.", 429);
    const body = await request.json().catch(() => null);
    const config = automationInput.safeParse(body?.settings);
    if (body?.mode === "preview" && config.success) {
      const { count, error } = await db.rpc(
        "collabio_stale_candidates",
        {
          p_days: config.data.staleDays,
          p_lead: config.data.warningLead,
        },
        { count: "exact", head: true },
      );
      if (error) throw error;
      return NextResponse.json({ eligible: count ?? 0 }, noStore);
    }
    if (body?.mode === "settings" && config.success) {
      if (
        (config.data.staleEnabled || config.data.statementsEnabled) &&
        !process.env.RESEND_API_KEY
      )
        return jsonError(
          "Configure RESEND_API_KEY before enabling email automation.",
          409,
        );
      const result = await db
        .from("app_settings")
        .upsert({
          key: "workspace_automation",
          value: config.data,
          updated_by: user.id,
          updated_at: new Date().toISOString(),
        });
      if (result.error) throw result.error;
      return NextResponse.json({ saved: true }, noStore);
    }
    const override = overrideInput.safeParse(body?.override);
    if (body?.mode !== "override" || !override.success)
      return jsonError(
        "Check the days, warning lead, and workspace settings.",
        400,
      );
    const { partnershipId, enabled } = override.data;
    const pair = await db
      .from("listed_partnerships")
      .select("id")
      .eq("id", partnershipId)
      .or(partnershipScope(user.id, "admin"))
      .maybeSingle();
    if (pair.error) throw pair.error;
    if (!pair.data) return jsonError("Workspace unavailable.", 404);
    const result =
      enabled === null
        ? await db
            .from("statement_automation_overrides")
            .delete()
            .eq("partnership_id", partnershipId)
        : await db
            .from("statement_automation_overrides")
            .upsert({
              partnership_id: partnershipId,
              enabled,
              updated_by: user.id,
              updated_at: new Date().toISOString(),
            });
    if (result.error) throw result.error;
    return NextResponse.json({ saved: true }, noStore);
  } catch {
    return jsonError("Could not update automation settings.", 503);
  }
}
