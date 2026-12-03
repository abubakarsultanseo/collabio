import { canAccessPartnership } from "@/server/partnership-scope";
import { NextResponse } from "next/server";
import { Resend } from "resend";
import { z } from "zod";
import { renderCollabioEmail } from "@/lib/email-template";
import { emailFrom } from "@/lib/email-notifications";
import {
  exchangeStatement,
  statementCsv,
  statementPdf,
  statementRows,
  statementBalanceLabel,
} from "@/server/exchange-statement";
import {
  errorCode,
  jsonError,
  limited,
  workflowSession,
} from "@/server/workflow-access";

const input = z.object({
  partner: z.string().uuid(),
  month: z.string().regex(/^20\d{2}-(0[1-9]|1[0-2])$/),
  format: z.enum(["csv", "pdf", "json"]).default("json"),
});
type Params = z.infer<typeof input>;

async function report(
  params: Params,
  session: NonNullable<Awaited<ReturnType<typeof workflowSession>>>,
) {
  const db = session.db;
  const [pair, preferences, permission] = await Promise.all([
    db
      .from("partnerships")
      .select("user_a_id,user_b_id,workspace_private")
      .eq("id", params.partner)
      .maybeSingle(),
    db
      .from("collabio_user_preferences")
      .select("timezone")
      .eq("user_id", session.user.id)
      .maybeSingle(),
    session.profile.role === "admin"
      ? Promise.resolve(null)
      : db
          .from("partner_permissions")
          .select("download_reports,view_requests")
          .eq("partner_id", session.user.id)
          .maybeSingle(),
  ]);
  if (pair.error || preferences.error || permission?.error)
    throw pair.error ?? preferences.error ?? permission?.error;
  if (
    !pair.data || !canAccessPartnership(pair.data,session.user.id,session.profile.role) ||
    (session.profile.role !== "admin" &&
      (permission?.data?.download_reports !== true || permission.data.view_requests === false))
  )
    return null;
  const result = await exchangeStatement(
    db,
    params.partner,
    params.month,
    preferences.data?.timezone ?? "Asia/Karachi",
  );
  if (!result) return null;
  const rows = statementRows(result);
  const generatedAt = new Date().toISOString();
  const balanceAsOf = statementBalanceLabel(generatedAt);
  return { result, rows, pair: pair.data, generatedAt, balanceAsOf };
}

export async function GET(request: Request) {
  try {
    const session = await workflowSession();
    if (!session) return jsonError("Sign in to continue.", 401);
    const parsed = input.safeParse(
      Object.fromEntries(new URL(request.url).searchParams),
    );
    if (!parsed.success)
      return jsonError("Choose a valid partner and month.", 400);
    const params = parsed.data;
    const data = await report(params, session);
    if (!data) return jsonError("Statement unavailable.", 404);
    if (params.format === "json")
      return NextResponse.json({
        ...data.result,
        rows: data.rows,
        generatedAt: data.generatedAt,
        balanceAsOf: data.balanceAsOf,
      });
    const title = `Collabio exchange statement | ${params.month}`;
    const payload =
      params.format === "csv"
        ? statementCsv([[title], [data.balanceAsOf], ...data.rows])
        : new Uint8Array(
            statementPdf(title, [
              data.result.name,
              data.balanceAsOf,
              ...data.rows.map((row) => row.join("  |  ")),
            ]),
          );
    return new Response(payload, {
      headers: {
        "Content-Type":
          params.format === "csv"
            ? "text/csv; charset=utf-8"
            : "application/pdf",
        "Content-Disposition": `attachment; filename="collabio-statement-${params.month}.${params.format}"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error) {
    console.error("Statement failed", errorCode(error));
    return jsonError("Could not generate statement.", 500);
  }
}

export async function POST(request: Request) {
  try {
    const session = await workflowSession();
    if (!session || session.profile.role !== "admin")
      return jsonError("Admin access required.", 403);
    if (!process.env.RESEND_API_KEY)
      return jsonError("Email delivery is not configured.", 503);
    const parsed = input.safeParse(await request.json().catch(() => null));
    if (!parsed.success)
      return jsonError("Choose a valid partner and month.", 400);
    const data = await report(parsed.data, session);
    if (!data) return jsonError("Statement unavailable.", 404);
    if (await limited(session.db, `statement:${session.user.id}`, 600, 8))
      return jsonError("Try again in a few minutes.", 429);
    const { data: receivers, error } = await session.db
      .from("profiles")
      .select("email,full_name")
      .in("id", [data.pair.user_a_id, data.pair.user_b_id])
      .eq("role", "partner")
      .eq("account_status", "active")
      .is("deleted_at", null);
    if (error) throw error;
    if (receivers?.length !== 1 || !receivers[0].email)
      return jsonError("The partner has no active email address.", 409);
    const title = `Collabio exchange statement · ${parsed.data.month}`;
    const { error: sendError } = await new Resend(
      process.env.RESEND_API_KEY,
    ).emails.send({
      from: emailFrom(),
      to: receivers[0].email,
      subject: title,
      ...renderCollabioEmail({
        title,
        recipient: receivers[0].full_name,
        message: "Your exchange statement is attached.",
      }),
      attachments: [
        {
          filename: `Collabio-${parsed.data.month}.pdf`,
          content: statementPdf(title, [
            data.result.name,
            data.balanceAsOf,
            ...data.rows.map((row) => row.join("  |  ")),
          ]).toString("base64"),
        },
      ],
    });
    if (sendError) throw sendError;
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Statement email failed", errorCode(error));
    return jsonError("Could not send the statement.", 500);
  }
}
