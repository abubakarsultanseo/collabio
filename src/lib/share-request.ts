import {
  requestTypeLabels,
  type RequestContent,
  type RequestType,
} from "@/lib/request-content";

export const copyFields = [
  "Partner",
  "Page",
  "Anchor",
  "Link",
  "Instructions",
  "Notes",
  "Deadline",
] as const;
type CopyField = (typeof copyFields)[number];

export type ShareableRequest = RequestContent & {
  request_code?: number;
  notes?: string | null;
  deadline_at?: string | null;
};

export function shareRequest(
  row: ShareableRequest,
  partner: string,
  fields: readonly CopyField[] = copyFields,
  timezone = "Asia/Karachi",
) {
  let deadline = "";
  if (
    row.deadline_at &&
    !row.import_date_unknown &&
    Number.isFinite(Date.parse(row.deadline_at))
  ) {
    deadline = new Intl.DateTimeFormat("en-PK", {
      dateStyle: "medium",
      timeStyle: "short",
      timeZone: timezone,
    }).format(new Date(row.deadline_at));
  }
  const instructions = [
    row.instructions,
    row.original_content && `Original content: ${row.original_content}`,
    row.edited_content && `Edited content: ${row.edited_content}`,
    row.listicle_position && `Position: ${row.listicle_position}`,
  ]
    .filter(Boolean)
    .join("\n");
  const info: Record<CopyField, string | null | undefined> = {
    Partner: partner,
    Page: row.placement_page_url,
    Anchor: row.anchor_text,
    Link: row.target_link,
    Instructions: instructions,
    Notes: row.notes,
    Deadline: deadline,
  };
  return [
    `Request${row.request_code ? ` #${row.request_code}` : ""} — ${requestTypeLabels[row.request_type as RequestType] ?? row.request_type}`,
    ...fields.flatMap((label) =>
      info[label] ? [`${label}: ${info[label]}`] : [],
    ),
    row.document_url && `Document: ${row.document_url}`,
    row.attachment_name && `Attachment: ${row.attachment_name}`,
    row.live_url && `Published URL: ${row.live_url}`,
  ]
    .filter(Boolean)
    .join("\n");
}
