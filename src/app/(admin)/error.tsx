"use client";
import { useEffect } from "react";
import { Button } from "@/components/ui/button";

export default function WorkspaceError({ reset }: { reset: () => void }) {
  useEffect(() => {
    const first = location.pathname.split("/")[1];
    const section =
      first === "requests"
        ? "Requests"
        : first === "messages"
          ? "Chats"
          : first === "dashboard"
            ? "Dashboard"
            : "Workspace";
    void fetch("/api/workflow-errors", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ section }),
    }).catch(() => {});
  }, []);
  return (
    <section className="os-card space-y-3 p-5" role="alert">
      <h2 className="font-semibold">This page could not load</h2>
      <Button type="button" onClick={reset}>
        Try again
      </Button>
    </section>
  );
}
