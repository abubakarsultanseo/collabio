import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import {
  errorCode,
  jsonError,
  workflowSession,
} from "@/server/workflow-access";

export async function POST(request: Request) {
  try {
    if (!(await workflowSession()))
      return jsonError("Sign in to continue.", 401);
    const parsed = z
      .object({ ids: z.array(z.string().uuid()).min(1).max(100) })
      .safeParse(await request.json().catch(() => null));
    if (!parsed.success) return jsonError("Select 1 to 100 requests.", 400);
    const client = await createClient();
    const { data, error } = await client
      .from("requests")
      .select(
        "id,request_code:partner_request_number,placement_page_url,anchor_text,target_link,request_type,instructions,notes,deadline_at,original_content,edited_content,document_url,listicle_position,attachment_name,live_url,import_date_unknown",
      )
      .in("id", parsed.data.ids);
    if (error) throw error;
    return NextResponse.json({ rows: data ?? [] });
  } catch (error) {
    console.error("Request copy lookup failed", errorCode(error));
    return jsonError("Could not load selected requests.", 500);
  }
}
