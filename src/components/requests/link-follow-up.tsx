"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/components/app/toast";

export function LinkFollowUp({
  id,
  number,
  partner,
  url,
}: {
  id: string;
  number: number;
  partner?: string;
  url: string;
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [body, setBody] = useState("");
  const [inApp, setInApp] = useState(true);
  const [email, setEmail] = useState(false);
  const [error, setError] = useState("");
  const [messageId, setMessageId] = useState("");
  const notify = useToast();
  return (
    <>
      <Button
        variant="outline"
        type="button"
        onClick={() => {
          setBody(
            `Hi ${partner || "there"}, the link for request #${number} looks removed or changed. Could you restore it on this page? ${url}`,
          );
          setInApp(true);
          setEmail(false);
          setError("");
          setMessageId(crypto.randomUUID());
          setOpen(true);
        }}
      >
        Message partner
      </Button>
      <Dialog
        open={open}
        onOpenChange={(next) => {
          if (!busy) setOpen(next);
        }}
      >
        <DialogContent
          title="Message partner"
          description="Review the message and choose how you want to send it."
          closeDisabled={busy}
        >
          <form
            className="space-y-3"
            onSubmit={async (event) => {
              event.preventDefault();
              if (busy || !body.trim() || (!email && !inApp)) return;
              setBusy(true);
              setError("");
              try {
                const response = await fetch("/api/requests/link-follow-up", {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({
                    id,
                    messageId,
                    message: body,
                    email,
                    inApp,
                  }),
                });
                const data = await response.json();
                if (!response.ok) throw new Error(data.error);
                if (data.alreadyProcessed)
                  notify("This follow-up has already been processed.");
                else if (email && !data.emailSent) {
                  notify(
                    data.inAppSent
                      ? "In-app notification sent. Email delivery failed."
                      : "Email delivery failed.",
                    "error",
                  );
                } else notify("Follow-up sent.");
                setOpen(false);
              } catch (failure) {
                setError(
                  failure instanceof Error
                    ? failure.message
                    : "Could not send the follow-up.",
                );
              } finally {
                setBusy(false);
              }
            }}
          >
            <label className="block">
              Message
              <Textarea
                value={body}
                maxLength={2000}
                rows={5}
                required
                onChange={(event) => setBody(event.target.value)}
              />
            </label>
            <label className="flex gap-2">
              <input
                type="checkbox"
                checked={inApp}
                onChange={(event) => setInApp(event.target.checked)}
              />{" "}
              Send in-app notification
            </label>
            <label className="flex gap-2">
              <input
                type="checkbox"
                checked={email}
                onChange={(event) => setEmail(event.target.checked)}
              />{" "}
              Send by email
            </label>
            {error && <p role="alert">{error}</p>}
            <Button
              type="submit"
              disabled={busy || !body.trim() || (!email && !inApp)}
            >
              {busy ? "Sending…" : "Send follow-up"}
            </Button>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
