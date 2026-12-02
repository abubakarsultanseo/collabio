import type { Database } from "@/server/workflow-access";

export async function exchangeStatement(
  db: Database,
  partnershipId: string,
  month: string,
  timezone: string,
) {
  const { data, error } = await db.rpc("collabio_exchange_statement", {
    p_pair: partnershipId,
    p_month: `${month}-01`,
    p_timezone: timezone,
  });
  if (error) throw error;
  return data as {
    name: string;
    side_a: string;
    side_b: string;
    a_sent: number;
    b_sent: number;
    a_live: number;
    b_live: number;
    a_due: number;
    b_due: number;
    a_total_live: number;
    b_total_live: number;
  } | null;
}

export function statementRows(
  result: NonNullable<Awaited<ReturnType<typeof exchangeStatement>>>,
) {
  return [
    ["Metric", result.side_a, result.side_b],
    ["Requests sent this month", result.a_sent, result.b_sent],
    ["Requests received this month", result.b_sent, result.a_sent],
    ["Placements that went live this month", result.a_live, result.b_live],
    [
      "Total live placements (current)",
      result.a_total_live,
      result.b_total_live,
    ],
    ["Links still owed (current)", result.a_due, result.b_due],
  ];
}

export function statementBalanceLabel(generatedAt: string) {
  return (
    "Balance is as of " + generatedAt.replace("T", " ").slice(0, 16) + " UTC"
  );
}

export function statementCsv(rows: (string | number)[][]) {
  return rows
    .map((row) =>
      row
        .map((cell) => {
          let text = String(cell);
          if (typeof cell === "string" && /^\s*[=+@-]/.test(text))
            text = `'${text}`;
          return `"${text.replaceAll('"', '""')}"`;
        })
        .join(","),
    )
    .join("\r\n");
}

export function statementPdf(title: string, lines: string[]) {
  const escape = (text: string) =>
    text
      .normalize("NFKD")
      .replace(/[^\x20-\x7E]/g, "")
      .replace(/[\\()]/g, "\\$&");
  const body = [
    "BT /F1 20 Tf 56 775 Td",
    `(${escape(title)}) Tj`,
    "/F1 11 Tf",
    ...lines.map((line) => `0 -27 Td (${escape(line)}) Tj`),
    "ET",
  ].join("\n");
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    `<< /Length ${Buffer.byteLength(body)} >>\nstream\n${body}\nendstream`,
  ];
  let file = "%PDF-1.4\n";
  const offsets = objects.map((object, index) => {
    const offset = Buffer.byteLength(file);
    file += `${index + 1} 0 obj\n${object}\nendobj\n`;
    return offset;
  });
  return Buffer.from(
    `${file}xref\n0 6\n0000000000 65535 f \n${offsets.map((entry) => `${String(entry).padStart(10, "0")} 00000 n \n`).join("")}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${Buffer.byteLength(file)}\n%%EOF\n`,
  );
}
