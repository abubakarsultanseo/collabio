"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/app/toast";

export function BackupAction({ id }: { id?: string }) {
  const [busy, setBusy] = useState(false);
  const router = useRouter();
  const notify = useToast();
  return (
    <Button
      variant={id ? "outline" : "default"}
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        try {
          const response = await fetch("/api/backups", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(
              id ? { action: "download", id } : { action: "create" },
            ),
          });
          const data = await response.json();
          if (!response.ok) throw new Error(data.error);
          if (data.url) location.assign(data.url);
          else {
            notify(
              data.id
                ? "Backup saved."
                : "A backup is already running or was recently saved.",
            );
            router.refresh();
          }
        } catch (error) {
          notify(
            error instanceof Error ? error.message : "Backup action failed.",
            "error",
          );
        } finally {
          setBusy(false);
        }
      }}
    >
      {busy ? "Working…" : id ? "Download" : "Back up now"}
    </Button>
  );
}
