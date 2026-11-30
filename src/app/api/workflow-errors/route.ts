import { z } from "zod";
import { NextResponse } from "next/server";
import { limited, workflowSession, jsonError } from "@/server/workflow-access";
import { reportWorkflowError } from "@/server/workflow-errors";

export async function POST(request: Request) {
  try {
    const session = await workflowSession();
    if (!session) return jsonError("Sign in to continue.", 401);
    const data = z
      .object({
        section: z.enum(["Requests", "Chats", "Dashboard", "Workspace"]),
      })
      .safeParse(await request.json().catch(() => null));
    if (!data.success) return jsonError("Invalid event.", 400);
    if (await limited(session.db, `stack-report:${session.user.id}`, 600, 12))
      return jsonError("Too many events.", 429);
    await reportWorkflowError(`UI · ${data.data.section}`, {
      code: "render_error",
    });
    return NextResponse.json({ success: true });
  } catch {
    return jsonError("Could not record the event.", 500);
  }
}
