import { reportWorkflowError } from "@/server/workflow-errors";
import { after, NextResponse } from "next/server";
import { z } from "zod";
import { parseImport } from "@/lib/import-requests";
import { importFormats } from "@/lib/request-import-templates";
import { xlsxToCsv } from "@/server/spreadsheet-upload";
import { createClient } from "@/lib/supabase/server";
import {
  errorCode,
  jsonError,
  limited,
  workflowSession,
} from "@/server/workflow-access";

const input = z.object({
  partner: z.string().uuid(),
  action: z.enum(["preview", "import"]),
  format: z.enum(importFormats),
  direction: z.enum(["sent", "received"]).optional(),
  blockName: z.string().trim().max(140).optional(),
});

export async function POST(request: Request) {
  try {
    const session = await workflowSession();
    if (!session || session.profile.role !== "partner")
      return jsonError("Partner access required.", 403);
    const db = session.db;
    if (await limited(db, `partner-import:${session.user.id}`, 60, 15))
      return jsonError("Try again in a minute.", 429);
    const form = await request.formData().catch(() => null);
    if (!form) return jsonError("Upload your history file.", 400);
    const parsed = input.safeParse(Object.fromEntries(form));
    const file = form.get("file");
    if (
      !parsed.success ||
      !(file instanceof File) ||
      file.size < 1 ||
      file.size > 2_000_000 ||
      !/\.(csv|xlsx)$/i.test(file.name)
    )
      return jsonError("Choose a CSV or XLSX file under 2 MB.", 400);
    const { partner, action, format, direction, blockName } = parsed.data;
    const [{ data: pair, error }, permission] = await Promise.all([
      db
        .from("partnerships")
        .select("id,user_a_id,user_b_id")
        .eq("id", partner)
        .maybeSingle(),
      db
        .from("partner_permissions")
        .select("add_new_requests,view_requests,update_request_status")
        .eq("partner_id", session.user.id)
        .maybeSingle(),
    ]);
    if (error || permission.error) throw error ?? permission.error;
    if (!pair || ![pair.user_a_id, pair.user_b_id].includes(session.user.id))
      return jsonError("Workspace unavailable.", 404);
    if (
      permission.data?.view_requests === false ||
      permission.data?.add_new_requests === false ||
      permission.data?.update_request_status !== true
    )
      return jsonError("Import is disabled for this account.", 403);
    const admin =
      pair.user_a_id === session.user.id ? pair.user_b_id : pair.user_a_id;
    let source: ReturnType<typeof parseImport>;
    try {
      const csv = /\.xlsx$/i.test(file.name)
        ? xlsxToCsv(Buffer.from(await file.arrayBuffer()))
        : await file.text();
      source = parseImport(csv, {
        format,
        direction,
        blockName,
        reverseDirection: true,
      });
    } catch (error) {
      return jsonError(
        error instanceof Error &&
          !/zlib|buffer|offset|inflation/i.test(error.message)
          ? error.message
          : "Could not read the workbook. Try downloading it as CSV.",
        400,
      );
    }
    if (action === "preview") {
      const client = await createClient();
      const first = source.rows.slice(0, 50);
      const candidates = first.length
        ? await client.rpc("collabio_duplicate_batch", {
            entries: first.map((row) => ({
              page: row.placement,
              anchor: row.anchor ?? "",
              target: row.target ?? "",
            })),
          })
        : { data: [] };
      const collisions = Array.isArray(candidates.data) ? candidates.data : [];
      return NextResponse.json({
        valid: source.rows.length,
        issues: source.issues,
        possibleDuplicates: first.flatMap((row, index) =>
          collisions[index]?.length
            ? [{ row: row.line, count: collisions[index].length }]
            : [],
        ),
        sample: source.rows
          .slice(0, 10)
          .map((row) => ({
            row: row.line,
            page: row.placement,
            anchor: row.anchor,
            direction: row.direction === "sent" ? "Received" : "Sent",
            status: row.status,
          })),
      });
    }
    if (source.issues.length || !source.rows.length)
      return jsonError("Fix the flagged rows before importing.", 422);
    const { data, error: importError } = await db.rpc(
      "import_collabio_requests",
      { p_admin: admin, p_partner: session.user.id, p_rows: source.rows },
    );
    if (importError) throw importError;
    return NextResponse.json({
      inserted: data,
      skipped: source.rows.length - Number(data),
    });
  } catch (error) {
    console.error("Partner history import failed", errorCode(error));
    after(() => reportWorkflowError("/api/requests/partner-import", error));
    return jsonError("Could not import this history.", 500);
  }
}
