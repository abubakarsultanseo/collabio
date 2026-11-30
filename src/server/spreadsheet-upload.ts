import { inflateRawSync } from "node:zlib";
import { DomUtils, parseDocument } from "htmlparser2";

function spreadsheetParts(bytes: Buffer) {
  const expected = new Map<string, Buffer>();
  let end = -1;
  for (
    let at = bytes.length - 22;
    at >= Math.max(0, bytes.length - 65557);
    at--
  ) {
    if (
      bytes.readUInt32LE(at) === 0x06054b50 &&
      at + 22 + bytes.readUInt16LE(at + 20) === bytes.length
    ) {
      end = at;
      break;
    }
  }
  if (end < 0 || bytes.readUInt16LE(end + 4) || bytes.readUInt16LE(end + 6))
    throw new Error("Choose a valid Excel workbook.");
  const count = bytes.readUInt16LE(end + 10);
  if (count > 2000) throw new Error("The workbook has too many entries.");
  let central = bytes.readUInt32LE(end + 16);
  for (let index = 0; index < count; index++) {
    if (central + 46 > end || bytes.readUInt32LE(central) !== 0x02014b50)
      throw new Error("The workbook directory is invalid.");
    const flags = bytes.readUInt16LE(central + 8),
      method = bytes.readUInt16LE(central + 10);
    const size = bytes.readUInt32LE(central + 20),
      expanded = bytes.readUInt32LE(central + 24);
    const nameSize = bytes.readUInt16LE(central + 28),
      extra = bytes.readUInt16LE(central + 30),
      comment = bytes.readUInt16LE(central + 32);
    const position = bytes.readUInt32LE(central + 42);
    const name = bytes
      .subarray(central + 46, central + 46 + nameSize)
      .toString("utf8");
    central += 46 + nameSize + extra + comment;
    if (
      ![
        "xl/worksheets/sheet1.xml",
        "xl/sharedStrings.xml",
        "xl/workbook.xml",
      ].includes(name)
    )
      continue;
    if (
      expected.has(name) ||
      flags & 1 ||
      ![0, 8].includes(method) ||
      expanded > 5 * 1024 * 1024 ||
      position + 30 > bytes.length ||
      bytes.readUInt32LE(position) !== 0x04034b50
    )
      throw new Error("A workbook entry is invalid.");
    const start =
      position +
      30 +
      bytes.readUInt16LE(position + 26) +
      bytes.readUInt16LE(position + 28);
    if (start + size > bytes.length)
      throw new Error("A workbook entry is truncated.");
    const member = bytes.subarray(start, start + size);
    const content =
      method === 8
        ? inflateRawSync(member, { maxOutputLength: 5 * 1024 * 1024 })
        : member;
    if (content.length !== expanded)
      throw new Error("The workbook entry size is invalid.");
    expected.set(name, content);
  }
  return expected;
}

export function xlsxToCsv(bytes: Buffer) {
  const parts = spreadsheetParts(bytes);
  const sheet = parts.get("xl/worksheets/sheet1.xml");
  if (!sheet) throw new Error("Put your data on the first Excel worksheet.");
  const tags = (text: string, name: string) =>
    DomUtils.getElementsByTagName(
      name,
      parseDocument(text, { xmlMode: true }).children,
      true,
    );
  const shared = parts.get("xl/sharedStrings.xml");
  const strings = shared
    ? tags(shared.toString(), "si").map((item) =>
        DomUtils.getElementsByTagName("t", item.children, true)
          .map((node) => DomUtils.textContent(node))
          .join(""),
      )
    : [];
  const rows = tags(sheet.toString(), "row");
  if (rows.length > 1010)
    throw new Error("Include at most 1,000 requests per import.");
  const output: string[][] = [];
  let width = 0;
  const dateSystem = /date1904="(?:1|true)"/.test(
    parts.get("xl/workbook.xml")?.toString() ?? "",
  )
    ? 24107
    : 25569;
  for (const row of rows) {
    const values: string[] = [];
    for (const cell of DomUtils.getElementsByTagName("c", row.children, true)) {
      const letters = /^([A-Z]{1,3})\d+$/.exec(cell.attribs.r ?? "")?.[1];
      let index = 0;
      if (letters)
        for (const letter of letters)
          index = index * 26 + letter.charCodeAt(0) - 64;
      if (!index || index > 100) continue;
      index--;
      const item = DomUtils.getElementsByTagName("v", cell.children, true)[0];
      const val = item ? DomUtils.textContent(item) : "";
      let value =
        cell.attribs.t === "s"
          ? (strings[Number(val)] ?? "")
          : cell.attribs.t === "inlineStr"
            ? DomUtils.getElementsByTagName("t", cell.children, true)
                .map((node) => DomUtils.textContent(node))
                .join("")
            : val;
      if (
        cell.attribs.t !== "s" &&
        /^(created|updated|viewed|deadline)$/i.test(output[0]?.[index] ?? "") &&
        /^\d{1,6}(?:\.\d+)?$/.test(value)
      ) {
        value = new Date(
          Math.round((Number(value) - dateSystem) * 86400000),
        ).toISOString();
      }
      if (value.trim()) {
        values[index] = value;
        width = Math.max(width, index + 1);
      }
    }
    if (values.length) output.push(values);
  }
  const csv = output
    .map((row) =>
      Array.from(
        { length: width },
        (_, index) => `"${(row[index] ?? "").replaceAll('"', '""')}"`,
      ).join(","),
    )
    .join("\n");
  if (Buffer.byteLength(csv) > 2_000_000)
    throw new Error("The sheet is too large after conversion.");
  return csv;
}
