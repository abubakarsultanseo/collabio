"use client";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { useToast } from "@/components/app/toast";

export function RequestShareDialog({ requestId, onClose }: { requestId: string; onClose: () => void }) {
  const notify = useToast();
  const [busy, setBusy] = useState(false);
  const [link, setLink] = useState("");
  const [error, setError] = useState("");
  async function copy(value: string) {
    try { await navigator.clipboard.writeText(value); notify("View link copied."); }
    catch { notify("Select and copy the view link.", "error"); }
  }
  async function update(action: "create" | "revoke") {
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/request-shares", {
        method:"POST",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({requestId,action}),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      if (action === "revoke") { setLink(""); notify("The view link was revoked."); return; }
      const value = new URL(data.path, location.origin).toString();
      setLink(value);
      await copy(value);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update the shared link.");
    } finally { setBusy(false); }
  }
  return <Dialog open onOpenChange={(next) => { if (!next && !busy) onClose(); }}>
    <DialogContent title="Share request" closeDisabled={busy}
      description="Anyone with the link can open a read-only preview for 7 days. Creating a link replaces the previous one.">
      {link && <Input aria-label="Read-only view link" value={link} readOnly onFocus={(event) => event.target.select()} />}
      {error && <p role="alert" className="mt-3 text-sm text-[var(--danger)]">{error}</p>}
      <div className="mt-4 flex flex-wrap gap-2">
        <Button type="button" disabled={busy} onClick={() => link ? void copy(link) : void update("create")}>{link ? "Copy view link" : "Create and copy view link"}</Button>
        <Button type="button" variant="outline" disabled={busy} onClick={() => void update("revoke")}>Revoke view link</Button>
      </div>
    </DialogContent>
  </Dialog>;
}
