import { requestViews } from "@/lib/request-statuses";
import type { Metadata } from "next";
import { initialRequestList, requestChoices } from "@/server/request-page";
import UnifiedRequestsWorkspace from "@/components/unified-requests-workspace";

export const metadata: Metadata = { title: "Requests | Collabio" };

export default async function RequestsPage({
  searchParams,
}: {
  searchParams: Promise<{
    partner?: string;
    view?: string;
    request?: string;
    statusGroup?: string;
  }>;
}) {
  const params = await searchParams;
  const group = requestViews.find(
    (view) => view.value === params.statusGroup,
  )?.value;
  const [received, sent, choices] = await Promise.all([
    initialRequestList("inbox", params.partner, group),
    initialRequestList("sent", params.partner, group),
    requestChoices(),
  ]);
  return (
    <div className="mx-auto max-w-7xl space-y-5">
      <h1 className="sr-only">Requests</h1>
      <UnifiedRequestsWorkspace
        received={received}
        sent={sent}
        statusGroup={group}
        choices={choices.options}
        statusShortcutEnabled={!process.env.RESEND_API_KEY}
      />
    </div>
  );
}
