"use client";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";

import { useToast } from "@/components/app/toast";
import { useState } from "react";
export default function InvitePartnerForm({
  onComplete,
  kind = "partner",
}: {
  onComplete?: () => void;
  kind?: "partner" | "team";
}) {
  const notify = useToast();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [company, setCompany] = useState("");
  const [website, setWebsite] = useState("");
  const [busy, setBusy] = useState(false);
  const [invitationUrl, setInvitationUrl] = useState("");
  const person = kind === "team" ? "Team member" : "Partner";
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setInvitationUrl("");
    try {
      const response = await fetch("/api/invitations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, email, company, website, kind }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Could not create invitation.");
      if (data.emailed) {
        notify("Invitation emailed.", "success");
        onComplete?.();
      } else {
        setInvitationUrl(data.invitationUrl);
        notify("Invitation created. Copy the link to share it.", "success");
      }
      setName("");
      setEmail("");
      setCompany("");
      setWebsite("");
    } catch (error) {
      notify(error instanceof Error ? error.message : "Could not send invitation.", "error");
    } finally {
      setBusy(false);
    }
  }
  return (
    <form onSubmit={submit} className="grid md:grid-cols-2 gap-3">
      <Input
        aria-label={person + " name"}
        placeholder={person + " name"}
        required
        value={name}
        onChange={(e) => setName(e.target.value)}
      />
      <Input
        type="email"
        aria-label={person + " email"}
        placeholder={person + " email"}
        required
        value={email}
        onChange={(e) => setEmail(e.target.value)}
      />
      <Input
        aria-label="Company (optional)"
        placeholder="Company (optional)"
        value={company}
        onChange={(e) => setCompany(e.target.value)}
      />
      <Input
        type="url"
        aria-label="Website (optional)"
        placeholder="Website (optional)"
        value={website}
        onChange={(e) => setWebsite(e.target.value)}
      />
      {invitationUrl && <div className="space-y-2 md:col-span-2">
        <Input aria-label="Invitation link" value={invitationUrl} readOnly onFocus={(event) => event.target.select()} />
        <Button type="button" variant="outline" onClick={async () => {
          try { await navigator.clipboard.writeText(invitationUrl); notify("Invitation link copied."); }
          catch { notify("Select and copy the invitation link.", "error"); }
        }}>Copy invitation link</Button>
      </div>}
      <div className="md:col-span-2">
        <Button disabled={busy}>
          {busy ? "Sending..." : "Send invitation"}
        </Button>
      </div>
    </form>
  );
}
