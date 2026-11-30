import { NextResponse } from "next/server";
import { z } from "zod";
import {
  errorCode,
  jsonError,
  workflowSession,
} from "@/server/workflow-access";
import { linkSettingsInput } from "@/server/link-state";

const settingsInput = z.object({
  email_actions_enabled: z.boolean(),
  email_action_days: z.number().int().min(1).max(30),
  digest_default_hour: z.number().int().min(0).max(23),
  backup_retention: z.number().int().min(1).max(12),
  link_checker: linkSettingsInput,
});

export async function POST(request: Request) {
  try {
    const session = await workflowSession();
    if (!session || session.profile.role !== "admin")
      return jsonError("Admin access required.", 403);
    const parsed = settingsInput.safeParse(
      await request.json().catch(() => null),
    );
    if (!parsed.success) return jsonError("Review the settings values.", 400);
    const { error } = await session.db
      .from("app_settings")
      .upsert(
        Object.entries(parsed.data).map(([key, value]) => ({
          key,
          value,
          updated_by: session.user.id,
          updated_at: new Date().toISOString(),
        })),
      );
    if (error) throw error;
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Workflow settings update failed", errorCode(error));
    return jsonError("Could not save these settings.", 500);
  }
}
