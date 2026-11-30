import { NextResponse } from "next/server";
import { z } from "zod";
import { backupBucket, runBackup } from "@/server/workflow-jobs";
import {
  errorCode,
  jsonError,
  limited,
  workflowSession,
} from "@/server/workflow-access";

export const maxDuration = 60;

export async function POST(request: Request) {
  try {
    const session = await workflowSession();
    if (!session || session.profile.role !== "admin")
      return jsonError("Admin access required.", 403);
    const input = z
      .discriminatedUnion("action", [
        z.object({ action: z.literal("create") }),
        z.object({ action: z.literal("download"), id: z.string().uuid() }),
      ])
      .safeParse(await request.json().catch(() => null));
    if (!input.success) return jsonError("Invalid backup action.", 400);
    if (input.data.action === "create") {
      if (await limited(session.db, `backup:${session.user.id}`, 600, 2))
        return jsonError("Try again in a few minutes.", 429);
      return NextResponse.json({
        id: await runBackup(
          session.db,
          `manual-${Math.floor(Date.now() / 600000)}`,
        ),
      });
    }
    const { data: backup, error } = await session.db
      .from("workflow_backups")
      .select("storage_path")
      .eq("id", input.data.id)
      .maybeSingle();
    if (error) throw error;
    if (!backup) return jsonError("Backup unavailable.", 404);
    const { data, error: signingError } = await session.db.storage
      .from(backupBucket)
      .createSignedUrl(backup.storage_path, 60, {
        download: backup.storage_path,
      });
    if (signingError) throw signingError;
    return NextResponse.json(
      { url: data.signedUrl },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    console.error("Backup operation failed", errorCode(error));
    return jsonError("Could not complete backup action.", 500);
  }
}
