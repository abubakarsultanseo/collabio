import { NextResponse } from "next/server";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { cronAccess, errorCode, jsonError } from "@/server/workflow-access";
import {
  maintainWorkflow,
  runBackup,
  runDigests,
} from "@/server/workflow-jobs";

export const maxDuration = 60;

export async function GET(request: Request) {
  const denied = cronAccess(request);
  if (denied) return denied;
  const action = z
    .enum(["hourly", "backup"])
    .safeParse(new URL(request.url).searchParams.get("action") ?? "hourly");
  if (!action.success) return jsonError("Invalid job.", 400);
  try {
    const db = createAdminClient();
    if (action.data === "backup") {
      const key = Math.floor((Date.now() / 86400000 - 4) / 7);
      return NextResponse.json({
        backup: await runBackup(db, `weekly-${key}`),
      });
    }
    const [digest] = await Promise.all([runDigests(db), maintainWorkflow(db)]);
    return NextResponse.json({ digest });
  } catch (error) {
    console.error("Workflow job failed", errorCode(error));
    return jsonError("The workflow job could not finish.", 500);
  }
}
