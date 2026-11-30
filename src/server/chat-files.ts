import { randomUUID } from "node:crypto";
import type { Database } from "@/server/workflow-access";

export const chatBucket = "chat-attachments";
export const maxChatFile = 10 * 1024 * 1024;
export const fileMimes: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  gif: "image/gif",
  pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  csv: "text/csv",
  txt: "text/plain",
};

export function fileFormat(name: string, mime: string) {
  const extension = name.split(".").at(-1)?.toLowerCase() ?? "";
  const expected = fileMimes[extension];
  if (
    !expected ||
    (mime &&
      mime !== expected &&
      !(extension === "csv" && mime === "application/vnd.ms-excel"))
  )
    return null;
  return { extension, mime: expected };
}

export async function createChatUpload(
  db: Database,
  options: {
    owner: string;
    thread: string;
    name: string;
    mime: string;
    size: number;
  },
) {
  const format = fileFormat(options.name, options.mime);
  if (!format || options.size < 1 || options.size > maxChatFile) return null;
  const id = randomUUID();
  const name =
    options.name
      .split(/[\\/]/)
      .at(-1)
      ?.replace(/[\r\n\x00-\x1F]/g, "")
      .trim()
      .slice(0, 180) || `attachment.${format.extension}`;
  const path = `${options.thread}/${id}.${format.extension}`;
  const { error: insertError } = await db.from("collabio_chat_uploads").insert({
    id,
    owner_id: options.owner,
    thread_key: options.thread,
    storage_path: path,
    original_name: name,
    mime_type: format.mime,
    size_bytes: options.size,
  });
  if (insertError) throw insertError;
  const { data, error } = await db.storage
    .from(chatBucket)
    .createSignedUploadUrl(path, { upsert: false });
  if (error) throw error;
  return {
    id,
    token: data.token,
    path: data.path,
    url: data.signedUrl,
    mime: format.mime,
  };
}

export function matchesFile(bytes: Buffer, extension: string) {
  switch (extension) {
    case "png":
      return bytes
        .subarray(0, 8)
        .equals(Buffer.from("89504e470d0a1a0a", "hex"));
    case "jpg":
    case "jpeg":
      return bytes.subarray(0, 3).equals(Buffer.from("ffd8ff", "hex"));
    case "gif":
      return /^GIF8[79]a$/.test(bytes.toString("ascii", 0, 6));
    case "webp":
      return (
        bytes.toString("ascii", 0, 4) === "RIFF" &&
        bytes.toString("ascii", 8, 12) === "WEBP"
      );
    case "pdf":
      return bytes.toString("ascii", 0, 5) === "%PDF-";
    case "docx":
    case "xlsx":
      return (
        bytes.subarray(0, 4).equals(Buffer.from("504b0304", "hex")) &&
        bytes.includes("[Content_Types].xml") &&
        bytes.includes(
          extension === "docx" ? "word/document.xml" : "xl/workbook.xml",
        ) &&
        !bytes.includes("vbaProject.bin")
      );
    case "csv":
    case "txt":
      try {
        const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
        return (
          !text.includes("\u0000") &&
          !/^\s*(?:<!doctype\s+html|<(?:html|svg|script)\b)/i.test(text)
        );
      } catch {
        return false;
      }
    default:
      return false;
  }
}

export async function verifyChatUpload(
  db: Database,
  id: string,
  owner: string,
  thread: string,
  messageId: string,
) {
  const { data: record, error } = await db
    .from("collabio_chat_uploads")
    .select("*")
    .eq("id", id)
    .eq("owner_id", owner)
    .eq("thread_key", thread)
    .maybeSingle();
  if (error) throw error;
  if (!record) return false;
  if (record.message_id) return record.message_id === messageId;
  if (Date.parse(record.expires_at) <= Date.now()) return false;
  const bucket = db.storage.from(chatBucket);
  const object = await bucket.info(record.storage_path);
  if (
    object.error ||
    !object.data ||
    Number(object.data.size) !== Number(record.size_bytes) ||
    object.data.contentType !== record.mime_type
  )
    return false;
  const downloaded = await bucket.download(record.storage_path);
  if (
    downloaded.error ||
    !downloaded.data ||
    downloaded.data.size !== Number(record.size_bytes)
  )
    return false;
  const bytes = Buffer.from(await downloaded.data.arrayBuffer());
  return matchesFile(
    bytes,
    String(record.storage_path).split(".").at(-1) ?? "",
  );
}
