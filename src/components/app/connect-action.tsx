"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/app/toast";

export function ConnectAction({ code, action, label }: {
  code: string; action: "request" | "accept" | "decline"; label: string;
}) {
  const router = useRouter();
  const notify = useToast();
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);

  async function submit() {
    setBusy(true);
    try {
      const response = await fetch("/api/connections", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code, action }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      if (data.partnershipId) router.push("/requests?partner=" + data.partnershipId);
      else if (action === "request") {
        setSent(true);
        notify("Connection request sent.");
      } else router.refresh();
    } catch (error) {
      notify(error instanceof Error ? error.message : "Could not connect.", "error");
    } finally {
      setBusy(false);
    }
  }
  return <Button type="button" size="sm" variant={action === "decline" ? "ghost" : "default"}
    disabled={busy || sent} onClick={() => void submit()}>{busy ? "Working…" : sent ? "Request sent" : label}</Button>;
}
