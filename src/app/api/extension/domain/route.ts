import { z } from "zod";
import {
  aiAccess,
  AIError,
  aiError,
  aiJson,
  aiPartners,
} from "@/server/ai-access";

const hostInput = z
  .string()
  .trim()
  .toLowerCase()
  .max(253)
  .regex(/^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/);
export async function GET(request: Request) {
  try {
    const { db, userId } = await aiAccess(request);
    const parsed = hostInput.safeParse(
      new URL(request.url).searchParams.get("host"),
    );
    if (!parsed.success)
      throw new AIError(400, "invalid_host", "Enter a valid website domain.");
    const host = parsed.data.replace(/^www\./, "");
    const partners = await aiPartners(db, userId);
    if (!partners.length)
      return aiJson({ history: [], suggestedPartnership: null });
    const { data, error } = await db
      .from("requests")
      .select("partnership_id,placement_page_url,status,anchor_text,created_at")
      .in(
        "partnership_id",
        partners.map((item) => item.id),
      )
      .or(
        [
          `placement_page_url.ilike.http*://${host}/*`,
          `placement_page_url.ilike.http*://www.${host}/*`,
          `placement_page_url.ilike.http*://${host}`,
          `placement_page_url.ilike.http*://www.${host}`,
        ].join(","),
      )
      .order("created_at", { ascending: false })
      .limit(12);
    if (error) throw error;
    const history = (data ?? [])
      .filter((row) => {
        try {
          return (
            new URL(row.placement_page_url).hostname
              .toLowerCase()
              .replace(/^www\./, "") === host
          );
        } catch {
          return false;
        }
      })
      .map((row) => ({
        partnershipId: row.partnership_id,
        partner: partners.find((item) => item.id === row.partnership_id)
          ?.counterpart,
        status: row.status,
        anchor: row.anchor_text,
        date: row.created_at,
      }));
    return aiJson({
      history,
      suggestedPartnership: history[0]?.partnershipId ?? null,
    });
  } catch (error) {
    return aiError(error);
  }
}
