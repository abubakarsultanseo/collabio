import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AuthCard } from "@/components/app/auth-card";
import { buttonVariants } from "@/components/ui/button";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { isInsertionInstruction } from "@/lib/request-content";
import { getWorkspaceAccess } from "@/server/auth";
import { sharedText, shareTokenHash, shareTokenPattern } from "@/server/request-shares";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Shared request | Collabio",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default async function SharePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!shareTokenPattern.test(token)) notFound();
  const db = createAdminClient();
  const { data: share, error } = await db.from("collabio_request_shares")
    .select("request_id,created_by").eq("token_hash", shareTokenHash(token))
    .gt("expires_at", new Date().toISOString()).maybeSingle();
  if (error) throw error;
  if (!share) notFound();
  const [result, sharer, access] = await Promise.all([
    db.from("requests").select("id,partnership_id,sender_id,receiver_id,partner_request_number,request_type,status,placement_page_url,anchor_text,target_link,original_content,edited_content,instructions")
      .eq("id", share.request_id).maybeSingle(),
    db.from("profiles").select("id").eq("id", share.created_by).eq("account_status", "active").is("deleted_at", null).maybeSingle(),
    getWorkspaceAccess(),
  ]);
  if (result.error || sharer.error) throw result.error ?? sharer.error;
  const row = result.data;
  if (!row || !sharer.data ||
      ![row.sender_id, row.receiver_id].includes(share.created_by)) notFound();
  let href: string | undefined;
  if (access.state === "active" && [row.sender_id,row.receiver_id].includes(access.user.id)) {
    const client = await createClient();
    const { data } = await client.from("requests").select("id").eq("id", row.id).maybeSingle();
    if (data) href = "/requests?" + new URLSearchParams({
      partner: row.partnership_id, request: row.id,
      view: access.user.id === row.receiver_id ? "received" : "sent",
      ...(row.status === "cancelled" ? { statusGroup: "cancelled" } : {}),
    });
  }
  const insertion = isInsertionInstruction(row.instructions);
  const fields = [
    ["Placement page", row.placement_page_url],
    ["Anchor text", row.anchor_text],
    ["Target URL", row.target_link],
    [insertion ? "After this" : "Original content", row.original_content],
    [insertion ? "Add this" : "Edited content", row.edited_content],
  ];
  return (
    <AuthCard title={`Request #${row.partner_request_number}`}
      description={`${row.request_type.replaceAll("_", " ")} · ${row.status.replaceAll("_", " ")} · Shared read-only view`}>
      <dl className="space-y-4">
        {fields.map(([label, value]) => sharedText(value) && (
          <div key={label} className="border-b border-[var(--border)] pb-3">
            <dt className="text-xs font-semibold text-[var(--muted)]">{label}</dt>
            <dd className="mt-1 whitespace-pre-wrap break-words text-sm">{value}</dd>
          </div>
        ))}
      </dl>
      {href ? <Link href={href} className={buttonVariants({ className: "mt-5" })}>Open in Collabio</Link>
        : access.state === "signed_out" && <Link href={`/login?next=${encodeURIComponent("/share/" + token)}`} className={buttonVariants({ className: "mt-5" })}>Sign in to Collabio</Link>}
    </AuthCard>
  );
}
