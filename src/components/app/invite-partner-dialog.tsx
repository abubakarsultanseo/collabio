"use client";

import { useState } from "react";
import { UserPlus } from "lucide-react";
import InvitePartnerForm from "@/components/invite-partner-form";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";

export function InvitePartnerDialog({ kind = "partner" }: { kind?: "partner" | "team" }) {
  const title = kind === "team" ? "Invite team member" : "Invite partner";
  const [open, setOpen] = useState(false);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button type="button">
          <UserPlus size={16} aria-hidden /> {title}
        </Button>
      </DialogTrigger>
      <DialogContent
        title={title}
        description={kind === "team" ? "Invite a colleague to manage their own partners." : "Send an invitation to work together."}
        className="max-w-xl"
      >
        <InvitePartnerForm kind={kind} onComplete={() => setOpen(false)} />
      </DialogContent>
    </Dialog>
  );
}
