"use client";

import { useEffect, useState } from "react";
import { FileText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/app/toast";

export type ChatAttachment = {
  id: string;
  original_name: string;
  mime_type: string;
  size_bytes: number;
};

export function ChatFile({
  file,
  messageId,
  kind,
  threadId,
}: {
  file: ChatAttachment;
  messageId: string;
  kind: string;
  threadId: string;
}) {
  const image = file.mime_type.startsWith("image/");
  const [preview, setPreview] = useState("");
  const [busy, setBusy] = useState(false);
  const notify = useToast();

  useEffect(() => {
    if (!image || !threadId) return;
    const controller = new AbortController();
    fetch("/api/chats", {
      method: "POST",
      signal: controller.signal,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        kind,
        threadId,
        action: "download",
        id: messageId,
        attachment: file.id,
        inline: true,
      }),
    })
      .then(async (response) => {
        if (response.ok && !controller.signal.aborted)
          setPreview((await response.json()).url);
      })
      .catch(() => {});
    return () => controller.abort();
  }, [file.id, image, kind, messageId, threadId]);

  async function open(inline: boolean) {
    setBusy(true);
    try {
      const response = await fetch("/api/chats", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind,
          threadId,
          action: "download",
          id: messageId,
          attachment: file.id,
          inline,
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      const link = document.createElement("a");
      link.href = data.url;
      link.rel = "noopener noreferrer";
      link.target = "_blank";
      link.click();
    } catch (error) {
      notify(
        error instanceof Error ? error.message : "Could not open file.",
        "error",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-1 rounded-lg bg-[var(--canvas)] p-2">
      {preview && (
        <button
          type="button"
          aria-label={`Open ${file.original_name}`}
          onClick={() => void open(true)}
        >
          {/* Signed Storage URLs expire shortly. Show an unoptimized thumbnail directly from private Storage. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={preview}
            alt={file.original_name}
            loading="lazy"
            className="max-h-40 max-w-full rounded object-contain"
          />
        </button>
      )}
      <div className="flex flex-wrap items-center gap-1 break-all text-xs">
        <FileText size={14} aria-hidden />
        {file.original_name} · {Math.ceil(file.size_bytes / 1024)} KB
      </div>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        disabled={busy}
        onClick={() => void open(false)}
      >
        Download
      </Button>
    </div>
  );
}

export function putChatFile(
  url: string,
  file: File,
  mime: string,
  progress: (percent: number) => void,
) {
  return new Promise<void>((resolve, reject) => {
    const uploader = new XMLHttpRequest();
    uploader.open("PUT", url);
    uploader.timeout = 120000;
    uploader.setRequestHeader("Content-Type", mime);
    uploader.setRequestHeader("Cache-Control", "max-age=0");
    uploader.setRequestHeader("x-upsert", "false");
    const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if (key) uploader.setRequestHeader("apikey", key);
    uploader.upload.onprogress = (event) => {
      if (event.lengthComputable)
        progress(Math.ceil((100 * event.loaded) / event.total));
    };
    uploader.onload = () => {
      if (uploader.status >= 200 && uploader.status < 300) resolve();
      else reject(new Error("Upload failed."));
    };
    uploader.onerror = () => reject(new Error("Upload failed."));
    uploader.ontimeout = () => reject(new Error("Upload timed out."));
    uploader.send(file);
  });
}
