import { cache } from "react";
import { z } from "zod";
import { requireUser } from "@/server/auth";
import { getProfile } from "@/server/profile";
import { requestList } from "@/server/request-list";
import { createAdminClient } from "@/lib/supabase/admin";
import type {
  InitialRequestList,
  Workspace,
} from "@/components/requests/request-list-cache";
import type { RequestView } from "@/lib/request-statuses";

export const requestChoices = cache(async () => {
  const user = await requireUser();
  const db = createAdminClient();
  const [profile, preference, choices] = await Promise.all([
    getProfile(user.id),
    db
      .from("profiles")
      .select("last_partnership_id")
      .eq("id", user.id)
      .maybeSingle(),
    db.rpc("collabio_request_choices", { p_viewer: user.id }),
  ]);
  if (choices.error) throw choices.error;
  return {
    user,
    role: profile?.role ?? "partner",
    options: (choices.data ?? []) as Workspace[],
    savedPartner: preference.data?.last_partnership_id as string | undefined,
  };
});

export async function initialRequestList(
  scope: "inbox" | "sent",
  selectedPartner?: string,
  group: RequestView = "all",
): Promise<InitialRequestList> {
  const { user, role, options, savedPartner } = await requestChoices();
  const requested = z.string().uuid().safeParse(selectedPartner).data;
  const selected = requested && options.find((item) => item.id === requested);
  const partnershipId = selected
    ? selected.id
    : (options.find((item) => item.id === savedPartner)?.id ?? options[0]?.id);
  if (!partnershipId)
    return {
      page: { requests: [], nextPage: null },
      at: Date.now(),
      view: group,
    };
  const params = new URLSearchParams({
    scope,
    view: group,
    paged: "1",
    fields: "summary",
    partnershipId,
  });
  const response = await requestList(params, { user, role });
  const data = await response.json();
  return response.ok
    ? {
        page: { requests: data.requests, nextPage: data.nextPage ?? null },
        at: Date.now(),
        partnershipId,
        view: group,
      }
    : {
        error: data.error ?? "Could not load requests.",
        at: Date.now(),
        partnershipId,
        view: group,
      };
}
