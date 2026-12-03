"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/app/toast";
import { ConfirmDialog } from "@/components/app/confirm-dialog";

export function PartnerTeamTabs({ current }: { current: "partners" | "team" }) {
  return <nav aria-label="Collaboration" className="flex w-fit rounded-full border border-[var(--border)] bg-[var(--card)] p-1">
    {([["Partners", "/partners", "partners"], ["Teams", "/team", "team"]] as const).map(([label, href, value]) =>
      <Link key={value} href={href} aria-current={current === value ? "page" : undefined}
        className={`min-w-28 rounded-full px-5 py-2.5 text-center text-sm font-semibold ${current === value ? "bg-[var(--brand-soft)] text-[var(--brand-dark)]" : "text-[var(--muted)] hover:text-[var(--text)]"}`}>
        {label}
      </Link>
    )}
  </nav>;
}

export function ProfileLinkButton({ code }: { code: string }) {
  const notify = useToast();
  return <Button type="button" variant="outline" size="sm" onClick={async () => {
    try {
      await navigator.clipboard.writeText(new URL("/connect/" + code, location.origin).toString());
      notify("Partner profile link copied.");
    } catch { notify("Could not copy the partner profile link.", "error"); }
  }}>Copy profile link</Button>;
}

export function RemoveTeamAccess({ id, kind, name }: { id: string; kind: "member" | "invitation"; name: string }) {
  const router = useRouter();
  const notify = useToast();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const label = kind === "member" ? "Remove from team" : "Revoke invitation";
  return <>
    <Button type="button" variant="outline" size="sm" onClick={() => setOpen(true)}>{label}</Button>
    <ConfirmDialog open={open} title={label} description={kind === "member"
      ? `Remove ${name} from this team? Their personal account and partner workspaces stay with them.`
      : `Revoke the pending invitation to ${name}?`}
      confirmLabel={label} busy={busy} onCancel={() => setOpen(false)}
      onConfirm={async () => {
        setBusy(true);
        try {
          const response = await fetch("/api/team-members?" + new URLSearchParams({ id, kind }), { method: "DELETE" });
          if (!response.ok) throw new Error((await response.json()).error);
          notify(kind === "member" ? "Team member removed." : "Invitation revoked.");
          setOpen(false);
          router.refresh();
        } catch (error) {
          notify(error instanceof Error ? error.message : "Could not update team.", "error");
        } finally { setBusy(false); }
      }}
    />
  </>;
}
