"use client";

import { useChatRealtime } from "@/components/chat/chat-realtime";
import { Copy } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/app/toast";
import {
  copyFields,
  shareRequest,
  type ShareableRequest,
} from "@/lib/share-request";

export function copyRequestPreferences() {
  try {
    const stored: unknown = JSON.parse(
      localStorage.getItem("collabio:copy-fields") ?? "null",
    );
    if (Array.isArray(stored))
      return copyFields.filter((field) => stored.includes(field));
  } catch {
    /* Browser storage is optional. */
  }
  return copyFields;
}

export async function copyPlainText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    return;
  } catch {
    const previous = document.activeElement;
    const input = document.createElement("textarea");
    input.value = text;
    input.setAttribute("aria-hidden", "true");
    input.style.position = "fixed";
    input.style.opacity = "0";
    (previous?.closest("[role=dialog]") ?? document.body).appendChild(input);
    try {
      input.select();
      if (!document.execCommand("copy")) throw new Error("Copy unavailable.");
    } finally {
      input.remove();
      if (previous instanceof HTMLElement) previous.focus();
    }
  }
}

export function CopyRequestButton({
  rows,
  label = "Copy request",
}: {
  rows: { request: ShareableRequest; partner: string }[];
  label?: string;
}) {
  const notify = useToast();
  const { preferences } = useChatRealtime();
  return (
    <Button
      type="button"
      size="sm"
      variant="outline"
      onClick={async () => {
        try {
          const fields = copyRequestPreferences();
          await copyPlainText(
            rows
              .map(({ request, partner }) =>
                shareRequest(request, partner, fields, preferences.timezone),
              )
              .join("\n\n"),
          );
          notify("Copied.");
        } catch {
          notify("Copy failed.", "error");
        }
      }}
    >
      <Copy size={14} aria-hidden />
      {label}
    </Button>
  );
}
