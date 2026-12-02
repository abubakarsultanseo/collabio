"use client";

import {
  Fragment,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import dynamic from "next/dynamic";
import { Copy, ExternalLink, Plus, Send, Smile } from "lucide-react";
import type { ChatTarget } from "@/components/chat/chat-context";
import { isDocumentRequest, requestLabel } from "@/lib/request-content";
import { Avatar } from "@/components/app/avatar";
import { useToast } from "@/components/app/toast";
import { StatusBadge, formatStatus } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import { QuickReplies } from "@/components/chat/quick-replies";
import { Textarea } from "@/components/ui/textarea";
import { createClient } from "@/lib/supabase/client";
import {
  chatChanged,
  chatRead,
  chatSync,
  useChatRealtime,
  type ChatEvent,
} from "@/components/chat/chat-realtime";
import {
  ChatFile,
  putChatFile,
  type ChatAttachment,
} from "@/components/chat/chat-file";
import type { RealtimeChannel } from "@supabase/supabase-js";

const EmojiPicker = dynamic(
  () => import("@/components/chat/chat-emoji-picker"),
);
const quickReactions = ["👍", "❤️", "😂", "😮", "😢", "🙏"];
type Reaction = { user_id: string; emoji: string };

type Message = {
  id: string;
  author_id: string;
  author?: { full_name: string; avatar_url: string | null } | null;
  body: string;
  created_at: string;
  reply_to_id?: string | null;
  edited_at?: string | null;
  deleted_at?: string | null;
  delivered_at?: string | null;
  read_at?: string | null;
  attachments?: ChatAttachment[];
  reactions?: Reaction[];
};
type Outbox = {
  id: string;
  body: string;
  state: "sending" | "failed";
  reply?: string;
  file?: File;
  upload?: string;
  progress?: number;
  error?: string;
};
type RequestDetails = {
  id: string;
  request_code: number;
  placement_page_url: string;
  anchor_text: string | null;
  target_link: string | null;
  document_url?: string | null;
  live_url?: string | null;
  attachment_name?: string | null;
  request_type: string;
  status: string;
};
type ThreadResponse = {
  messages: Message[];
  hasOlder: boolean;
  hasNewer?: boolean;
  firstUnreadId?: string;
  threadId?: string;
  adminId?: string;
  partnerId?: string;
  userId: string;
  canWrite: boolean;
  topic?: string;
  peerId?: string;
  canShowPresence?: boolean;
  lastSeenAt?: string | null;
  timezone?: string;
  title?: string;
  avatar_url?: string | null;
  request?: RequestDetails;
};

export type ChatSnapshot = {
  data: ThreadResponse;
  cursor?: Message;
  at: number;
};

class ThreadAccessError extends Error {}

function LinkifiedMessage({ text }: { text: string }) {
  return text
    .split(/((?:https?:\/\/|www\.)[^\s<>"']+)/gi)
    .map((part, index) => {
      if (!/^(?:https?:\/\/|www\.)/i.test(part)) return part;
      const cleaned = part.replace(/[.,!?;:]+$/, "");
      try {
        const url = new URL(
          /^www\./i.test(cleaned) ? `https://${cleaned}` : cleaned,
        );
        if (url.protocol !== "http:" && url.protocol !== "https:") return part;
        return (
          <span key={index}>
            <a
              className="text-[var(--brand-dark)] underline underline-offset-2"
              href={url.href}
              target="_blank"
              rel="noopener noreferrer"
            >
              {cleaned}
            </a>
            {part.slice(cleaned.length)}
          </span>
        );
      } catch {
        return part;
      }
    });
}

export function requestChatTitle(url: string, anchor: string) {
  try {
    return `${new URL(url).hostname} (${anchor})`;
  } catch {
    return anchor;
  }
}

function date(value: string) {
  return new Date(value).toLocaleString("en-PK", {
    timeZone: "Asia/Karachi",
    dateStyle: "medium",
    timeStyle: "short",
  });
}

async function chatAction(
  target: ChatTarget,
  action: string,
  id: string,
  extra?: Record<string, unknown>,
) {
  const response = await fetch("/api/chats", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      kind: target.kind,
      threadId: target.threadId,
      action,
      id,
      ...extra,
    }),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error ?? "Chat is unavailable.");
  return result;
}

export function ChatThread({
  target,
  open,
  initialDraft = "",
  onDraft,
  initialSnapshot,
  onSnapshot,
}: {
  target: ChatTarget;
  open: (target: ChatTarget) => void;
  initialDraft?: string;
  onDraft?: (value: string) => void;
  initialSnapshot?: ChatSnapshot;
  onSnapshot: (snapshot?: ChatSnapshot) => void;
}) {
  const notify = useToast();
  const { preferences } = useChatRealtime();
  const [reply, setReply] = useState<Message>();
  const [editing, setEditing] = useState<Message>();
  const [file, setFile] = useState<File>();
  const [filePreview, setFilePreview] = useState("");
  const [menu, setMenu] = useState(false);
  const [picker, setPicker] = useState<string | null>(null);
  const [bubble, setBubble] = useState<string | null>(null);
  const [firstUnreadId, setFirstUnreadId] = useState(
    initialSnapshot?.data.firstUnreadId,
  );
  const [jump, setJump] = useState(false);
  const [typing, setTyping] = useState(false);
  const [online, setOnline] = useState(false);
  const [lastOnline, setLastOnline] = useState<string>();
  const uploadInput = useRef<HTMLInputElement>(null);
  const textarea = useRef<HTMLTextAreaElement>(null);
  const press = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const privateChannel = useRef<RealtimeChannel | null>(null);
  const lastTyping = useRef(0);
  const [info, setInfo] = useState<ThreadResponse | null>(
    initialSnapshot?.data ?? null,
  );
  const [history, setHistory] = useState<Message[]>(
    initialSnapshot?.data.messages ?? [],
  );
  const [outbox, setOutbox] = useState<Outbox[]>([]);
  const [older, setOlder] = useState(initialSnapshot?.data.hasOlder ?? false);
  const [paging, setPaging] = useState(false);
  const [error, setError] = useState("");
  const [body, setBody] = useState(initialDraft);
  const [next, setNext] = useState<ChatTarget | undefined>();
  const list = useRef<HTMLDivElement>(null);
  const historyRef = useRef<Message[]>(initialSnapshot?.data.messages ?? []);
  const cursor = useRef(initialSnapshot?.cursor);
  const olderAvailable = useRef(initialSnapshot?.data.hasOlder ?? false);
  const resolvedThreadId = useRef(initialSnapshot?.data.threadId);
  const snapshot = useRef(onSnapshot);
  const savedFloor = useRef<{ height: number; top: number } | null>(null);
  const shouldScroll = useRef(true);
  const latestRead = useRef<string | null>(null);
  const readPending = useRef(false);
  const refreshing = useRef(false);
  const pending = useRef(new Set<string>());
  const actions = useRef(target);

  useEffect(() => {
    actions.current = target;
    snapshot.current = onSnapshot;
  }, [target, onSnapshot]);

  const markVisible = useCallback(async () => {
    const newest = historyRef.current.at(-1);
    const viewport = list.current;
    if (
      !newest ||
      !viewport ||
      document.hidden ||
      readPending.current ||
      latestRead.current === newest.id
    )
      return;
    if (viewport.scrollHeight - viewport.scrollTop - viewport.clientHeight > 80)
      return;
    readPending.current = true;
    try {
      const thread = actions.current;
      if (thread.threadId === "assigned" && !resolvedThreadId.current) return;
      await chatAction(
        { ...thread, threadId: resolvedThreadId.current ?? thread.threadId },
        "read",
        newest.id,
      );
      latestRead.current = newest.id;
      window.dispatchEvent(new Event(chatRead));
      actions.current.onRead?.(actions.current.threadId);
      setNext(actions.current.nextUnread?.());
    } catch {
      // The next refresh retries without advancing the local unread marker.
    } finally {
      readPending.current = false;
    }
  }, []);

  const fetchPage = useCallback(
    async (
      anchor?: Message,
      signal?: AbortSignal,
      direction = "before",
      message?: string,
    ): Promise<ThreadResponse> => {
      const params = new URLSearchParams({
        kind: target.kind,
        threadId: target.threadId,
      });
      if (message) params.set("message", message);
      if (anchor) {
        params.set(`${direction}At`, anchor.created_at);
        params.set(`${direction}Id`, anchor.id);
      }
      const response = await fetch(`/api/chats?${params}`, {
        cache: "no-store",
        signal,
      });
      const result = await response.json();
      if ([401, 403, 404].includes(response.status))
        throw new ThreadAccessError(
          result.error ?? "Conversation unavailable.",
        );
      if (!response.ok)
        throw new Error(result.error ?? "Could not open this chat.");
      return result;
    },
    [target.kind, target.threadId],
  );

  const refresh = useCallback(
    async (signal?: AbortSignal) => {
      if (document.hidden || refreshing.current) return;
      refreshing.current = true;
      try {
        let result: ThreadResponse;
        let pages = 0;
        const current = historyRef.current;
        const viewport = list.current;
        shouldScroll.current =
          !current.length ||
          (!!viewport &&
            viewport.scrollHeight - viewport.scrollTop - viewport.clientHeight <
              80);
        do {
          const after = cursor.current;
          result = await fetchPage(after, signal, "after");
          if (signal?.aborted) return;
          if (
            after &&
            resolvedThreadId.current &&
            result.threadId &&
            result.threadId !== resolvedThreadId.current
          ) {
            cursor.current = undefined;
            latestRead.current = null;
            historyRef.current = [];
            setHistory([]);
            setOutbox([]);
            setInfo(null);
            snapshot.current();
            result = await fetchPage(undefined, signal);
            if (signal?.aborted) return;
            olderAvailable.current = result.hasOlder;
            setOlder(result.hasOlder);
          }
          if (result.threadId) resolvedThreadId.current = result.threadId;
          if (!after) {
            setFirstUnreadId(result.firstUnreadId);
            olderAvailable.current = result.hasOlder;
            setOlder(result.hasOlder);
          }
          const known = new Set(
            historyRef.current.map((message) => message.id),
          );
          const incoming = result.messages.filter(
            (message) => !known.has(message.id),
          );
          if (incoming.length) {
            historyRef.current = [...historyRef.current, ...incoming].sort(
              (a, b) =>
                a.created_at.localeCompare(b.created_at) ||
                a.id.localeCompare(b.id),
            );
            setHistory(historyRef.current);
          }
          cursor.current = result.messages.at(-1) ?? cursor.current;
          pages += 1;
        } while (result.hasNewer && pages < 4);

        if (signal?.aborted) return;
        if (historyRef.current !== current) {
          const confirmed = new Set(
            historyRef.current.map((message) => message.id),
          );
          setOutbox((items) => items.filter((item) => !confirmed.has(item.id)));
        }
        const metadata = {
          ...result,
          messages: [],
          hasOlder: olderAvailable.current,
        };
        setInfo(metadata);
        snapshot.current({
          data: {
            ...metadata,
            messages: historyRef.current.slice(-80),
            hasOlder: olderAvailable.current || historyRef.current.length > 80,
          },
          cursor: cursor.current,
          at: Date.now(),
        });
        setError("");
        setNext(actions.current.nextUnread?.());
        void markVisible();
      } catch (caught) {
        if (signal?.aborted) return;
        if (caught instanceof ThreadAccessError) {
          snapshot.current();
          cursor.current = undefined;
          resolvedThreadId.current = undefined;
          setInfo(null);
          historyRef.current = [];
          setHistory([]);
          setOutbox([]);
          setOlder(false);
        }
        setError(
          caught instanceof Error
            ? caught.message
            : "Could not load this chat.",
        );
      } finally {
        refreshing.current = false;
      }
    },
    [fetchPage, markVisible],
  );

  useEffect(() => {
    const controller = new AbortController();
    const tick = () => void refresh(controller.signal);
    tick();
    window.addEventListener(chatSync, tick);
    return () => {
      controller.abort();
      refreshing.current = false;
      window.removeEventListener(chatSync, tick);
    };
  }, [refresh]);

  const refreshMessage = useCallback(
    async (id: string) => {
      try {
        const result = await fetchPage(undefined, undefined, "after", id);
        const message = result.messages[0];
        if (message) {
          historyRef.current = historyRef.current.map((item) =>
            item.id === id ? message : item,
          );
          setHistory(historyRef.current);
        }
      } catch {
        /* The next successful thread load will update this message. */
      }
    },
    [fetchPage],
  );

  const adminId = info?.adminId;
  const partnerId = info?.partnerId;
  useEffect(() => {
    function changed(event: Event) {
      const item = (event as CustomEvent<ChatEvent>).detail;
      if (item.table === "message_reactions") {
        if (
          item.row.message_kind === target.kind &&
          typeof item.row.message_id === "string" &&
          historyRef.current.some(
            (message) => message.id === item.row.message_id,
          )
        )
          void refreshMessage(item.row.message_id);
        return;
      }
      const same =
        target.kind === "request"
          ? item.table === "request_comments" &&
            item.row.request_id === target.threadId
          : item.table === "direct_chat_messages" &&
            item.row.partner_id === partnerId &&
            item.row.admin_id === adminId;
      if (!same) return;
      if (item.inserted) void refresh();
      else if (
        typeof item.row.id === "string" &&
        historyRef.current.some((message) => message.id === item.row.id)
      )
        void refreshMessage(item.row.id);
    }
    window.addEventListener(chatChanged, changed);
    return () => window.removeEventListener(chatChanged, changed);
  }, [
    target.kind,
    target.threadId,
    adminId,
    partnerId,
    refresh,
    refreshMessage,
  ]);

  const topic = info?.topic;
  const userId = info?.userId;
  const peerId = info?.peerId;
  const presenceAllowed = Boolean(
    info?.canShowPresence && !preferences.hide_last_seen,
  );
  useEffect(() => {
    if (!topic || !userId) return;
    const db = createClient();
    let timer: ReturnType<typeof setTimeout>;
    let away: ReturnType<typeof setTimeout>;
    let isTracking = false;
    const channel = db.channel(topic, {
      config: { private: true, presence: { key: userId } },
    });
    privateChannel.current = channel;
    function activity() {
      clearTimeout(away);
      if (!presenceAllowed || document.hidden) {
        if (isTracking) void channel.untrack();
        isTracking = false;
        return;
      }
      if (!isTracking) {
        isTracking = true;
        void channel.track({ userId }).then((status) => {
          if (status !== "ok") isTracking = false;
        });
      }
      away = setTimeout(() => {
        isTracking = false;
        void channel.untrack();
      }, 120000);
    }
    channel
      .on("broadcast", { event: "typing" }, (data) => {
        if (!peerId || data.payload?.userId !== peerId) return;
        clearTimeout(timer);
        setTyping(true);
        timer = setTimeout(() => setTyping(false), 4000);
      })
      .on("presence", { event: "sync" }, () => {
        if (!presenceAllowed || !peerId) {
          setOnline(false);
          return;
        }
        const here = Boolean(channel.presenceState()[peerId]?.length);
        setOnline(here);
        if (here) setLastOnline(new Date().toISOString());
      })
      .on("presence", { event: "leave" }, ({ key }) => {
        if (key === peerId) setLastOnline(new Date().toISOString());
      })
      .subscribe((status) => {
        if (status === "SUBSCRIBED") {
          isTracking = false;
          activity();
        }
      });
    document.addEventListener("visibilitychange", activity);
    window.addEventListener("pointerdown", activity);
    window.addEventListener("keydown", activity);
    return () => {
      privateChannel.current = null;
      clearTimeout(timer);
      clearTimeout(away);
      clearTimeout(press.current);
      void db.removeChannel(channel);
      document.removeEventListener("visibilitychange", activity);
      window.removeEventListener("pointerdown", activity);
      window.removeEventListener("keydown", activity);
    };
  }, [topic, userId, peerId, presenceAllowed]);

  useEffect(() => {
    if (!file?.type.startsWith("image/")) {
      setFilePreview("");
      return;
    }
    const url = URL.createObjectURL(file);
    setFilePreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  useLayoutEffect(() => {
    const viewport = list.current;
    if (viewport && savedFloor.current) {
      viewport.scrollTop =
        savedFloor.current.top +
        (viewport.scrollHeight - savedFloor.current.height);
      savedFloor.current = null;
    } else if (viewport && shouldScroll.current) {
      viewport.scrollTop = viewport.scrollHeight;
    }
    if (info) void markVisible();
  }, [history, info, outbox, markVisible]);

  async function loadOlder() {
    const first = historyRef.current[0];
    if (!first || paging) return;
    setPaging(true);
    try {
      const result = await fetchPage(first);
      const known = new Set(historyRef.current.map((message) => message.id));
      const viewport = list.current;
      if (viewport)
        savedFloor.current = {
          height: viewport.scrollHeight,
          top: viewport.scrollTop,
        };
      historyRef.current = [
        ...result.messages.filter((message) => !known.has(message.id)),
        ...historyRef.current,
      ];
      setHistory(historyRef.current);
      olderAvailable.current = result.hasOlder;
      setOlder(result.hasOlder);
    } catch (caught) {
      notify(
        caught instanceof Error
          ? caught.message
          : "Could not load older messages.",
        "error",
      );
    } finally {
      setPaging(false);
    }
  }

  async function send(item: Outbox) {
    if (pending.current.has(item.id)) return;
    pending.current.add(item.id);
    shouldScroll.current = true;
    setOutbox((items) =>
      items.some((current) => current.id === item.id)
        ? items.map((current) =>
            current.id === item.id ? { ...current, state: "sending" } : current,
          )
        : [...items, item],
    );
    try {
      const thread = {
        ...target,
        threadId: resolvedThreadId.current ?? target.threadId,
      };
      if (item.file && !item.upload) {
        const ticket = await chatAction(thread, "upload", item.id, {
          name: item.file.name,
          mime: item.file.type,
          size: item.file.size,
        });
        await putChatFile(ticket.url, item.file, ticket.mime, (progress) =>
          setOutbox((items) =>
            items.map((current) =>
              current.id === item.id ? { ...current, progress } : current,
            ),
          ),
        );
        item.upload = ticket.id;
      }
      const data = await chatAction(thread, "send", item.id, {
        body: item.body,
        reply: item.reply,
        upload: item.upload,
      });
      const saved = data.message as Message;
      if (!historyRef.current.some((message) => message.id === saved.id)) {
        historyRef.current = [...historyRef.current, saved].sort(
          (a, b) =>
            a.created_at.localeCompare(b.created_at) ||
            a.id.localeCompare(b.id),
        );
        setHistory(historyRef.current);
      }
      setOutbox((items) => items.filter((current) => current.id !== item.id));
    } catch (error) {
      setOutbox((items) =>
        items.map((current) =>
          current.id === item.id
            ? {
                ...item,
                state: "failed",
                error:
                  error instanceof Error ? error.message : "Could not send",
              }
            : current,
        ),
      );
    } finally {
      pending.current.delete(item.id);
    }
  }

  function chooseFile(candidate?: File) {
    if (!candidate) return;
    if (
      !/\.(png|jpe?g|webp|gif|pdf|docx|xlsx|csv|txt)$/i.test(candidate.name) ||
      !candidate.size ||
      candidate.size > 10485760
    ) {
      notify("Choose a supported file of up to 10 MB.", "error");
      return;
    }
    setFile(candidate);
    setMenu(false);
  }

  async function changeMessage(
    message: Message,
    action: string,
    extra?: Record<string, unknown>,
  ) {
    try {
      await chatAction(
        { ...target, threadId: resolvedThreadId.current ?? target.threadId },
        action,
        message.id,
        extra,
      );
      void refreshMessage(message.id);
      return true;
    } catch (error) {
      notify(
        error instanceof Error ? error.message : "Could not update message.",
        "error",
      );
      return false;
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if ((!body.trim() && !file) || !info?.canWrite) return;
    if (editing) {
      void changeMessage(editing, "edit", { body: body.trim() }).then((ok) => {
        if (ok) {
          setEditing(undefined);
          setBody("");
          onDraft?.("");
        }
      });
      return;
    }
    const item: Outbox = {
      id: crypto.randomUUID(),
      body: body.trim(),
      state: "sending",
      reply: reply?.id,
      file,
    };
    setBody("");
    setReply(undefined);
    setFile(undefined);
    onDraft?.("");
    void send(item);
  }

  function dayLabel(value: string) {
    return new Intl.DateTimeFormat("en-PK", {
      dateStyle: "full",
      timeZone: info?.timezone ?? "Asia/Karachi",
    }).format(new Date(value));
  }

  const lastSeen = lastOnline ?? info?.lastSeenAt;
  const recentlyActive = !!(
    lastSeen && Date.now() - Date.parse(lastSeen) < 90000
  );
  const status = typing
    ? "typing…"
    : presenceAllowed
      ? online || recentlyActive
        ? "online"
        : lastSeen
          ? `last seen ${new Intl.DateTimeFormat("en-PK", {
              dateStyle: "medium",
              timeStyle: "short",
              timeZone: info?.timezone ?? "Asia/Karachi",
            }).format(new Date(lastSeen))}`
          : ""
      : "";

  const request = info?.request;
  const title = request
    ? requestChatTitle(request.placement_page_url, requestLabel(request))
    : (info?.title ?? target.title ?? "Conversation");
  return (
    <>
      <header className="shrink-0 space-y-3 border-b border-[var(--border)] p-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            {target.kind === "direct" && (
              <div className="relative">
                <Avatar
                  name={title}
                  url={info?.avatar_url ?? target.avatarUrl}
                />
                {(online || recentlyActive) && presenceAllowed && (
                  <span
                    className="absolute bottom-0 right-0 size-2 rounded-full bg-[var(--green)]"
                    aria-label="Online"
                  />
                )}
              </div>
            )}
            <div>
              <h2 className="min-w-0 break-words text-base font-semibold">
                {title}
              </h2>
              {status && (
                <p className="text-xs text-[var(--muted)]" aria-live="polite">
                  {status}
                </p>
              )}
            </div>
          </div>
          {next && (
            <Button
              variant="secondary"
              size="sm"
              type="button"
              onClick={() => open(next)}
            >
              Next unread →
            </Button>
          )}
        </div>
        {(request || target.requestInfo?.code) && (
          <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--muted)]">
            <span>
              Request #{request?.request_code ?? target.requestInfo?.code}
            </span>
            {target.requestInfo?.partnerName && (
              <span>· {target.requestInfo.partnerName}</span>
            )}
            {request ? (
              <StatusBadge status={request.status} />
            ) : (
              target.requestInfo?.status && (
                <StatusBadge status={target.requestInfo.status} />
              )
            )}
            {request && (
              <span className="capitalize">
                {formatStatus(request.request_type)}
              </span>
            )}
          </div>
        )}
        {request && (
          <>
            <div className="flex flex-wrap items-center gap-3 text-xs font-medium text-[var(--brand-dark)]">
              <a
                href={request.placement_page_url}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1"
              >
                {isDocumentRequest(request.request_type)
                  ? "Site"
                  : "Placement page"}{" "}
                <ExternalLink size={12} aria-hidden />
              </a>
              {request.anchor_text && (
                <button
                  type="button"
                  className="inline-flex items-center gap-1"
                  onClick={() => {
                    void navigator.clipboard
                      .writeText(request.anchor_text ?? "")
                      .then(() => notify("Anchor copied."))
                      .catch(() =>
                        notify("Could not copy the anchor.", "error"),
                      );
                  }}
                >
                  <Copy size={12} aria-hidden /> Copy anchor
                </button>
              )}
              {request.target_link && (
                <a
                  href={request.target_link}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1"
                >
                  Target URL <ExternalLink size={12} aria-hidden />
                </a>
              )}
              {request.document_url && (
                <a
                  href={request.document_url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1"
                >
                  Document <ExternalLink size={12} aria-hidden />
                </a>
              )}
              {request.status === "live" && request.live_url && (
                <a
                  href={request.live_url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1"
                >
                  Published link <ExternalLink size={12} aria-hidden />
                </a>
              )}
              {request.attachment_name && (
                <a
                  href={`/api/requests/attachment?requestId=${request.id}`}
                  className="inline-flex items-center gap-1"
                >
                  Download document
                </a>
              )}
            </div>
          </>
        )}
      </header>

      <div
        ref={list}
        data-collabio-chat-thread
        aria-live="polite"
        onScroll={(event) => {
          const viewport = event.currentTarget;
          const below =
            viewport.scrollHeight - viewport.scrollTop - viewport.clientHeight >
            100;
          shouldScroll.current = !below;
          setJump(below);
          void markVisible();
        }}
        className="min-h-0 flex-1 space-y-3 overflow-y-auto bg-[var(--canvas)] p-4"
      >
        {error && (
          <div
            role="alert"
            className="rounded-lg border border-[var(--border)] bg-[var(--card)] p-3 text-sm"
          >
            <p>{error}</p>
            <Button
              className="mt-2"
              variant="secondary"
              size="sm"
              onClick={() => void refresh()}
            >
              Retry
            </Button>
          </div>
        )}
        {!info && !error && (
          <p role="status" className="text-sm text-[var(--muted)]">
            Loading conversation…
          </p>
        )}
        {older && (
          <Button
            variant="secondary"
            size="sm"
            className="mx-auto flex"
            disabled={paging}
            onClick={() => void loadOlder()}
          >
            {paging ? "Loading…" : "Load older messages"}
          </Button>
        )}
        {info && !error && !history.length && !outbox.length && (
          <p className="py-12 text-center text-sm text-[var(--muted)]">
            No messages yet. Start the conversation below.
          </p>
        )}
        {history.map((message, index) => {
          const own = message.author_id === info?.userId;
          const previous = history[index - 1];
          const quote = history.find((item) => item.id === message.reply_to_id);
          const grouped = [
            ...new Set(
              message.reactions?.map((reaction) => reaction.emoji) ?? [],
            ),
          ];
          return (
            <Fragment key={message.id}>
              {(!previous ||
                dayLabel(previous.created_at) !==
                  dayLabel(message.created_at)) && (
                <p className="text-center text-xs text-[var(--muted)]">
                  {dayLabel(message.created_at)}
                </p>
              )}
              {message.id === firstUnreadId && (
                <div className="my-1 text-center text-xs font-semibold text-[var(--brand-dark)]">
                  New messages
                </div>
              )}
              <div
                onPointerDown={(event) => {
                  if (event.pointerType === "touch")
                    press.current = setTimeout(
                      () => setBubble(message.id),
                      480,
                    );
                }}
                onPointerUp={() => clearTimeout(press.current)}
                onPointerCancel={() => clearTimeout(press.current)}
                className={`flex items-end gap-2 ${own ? "flex-row-reverse" : "justify-start"}`}
              >
                <Avatar
                  name={message.author?.full_name ?? (own ? "You" : title)}
                  url={message.author?.avatar_url}
                  className="size-6 text-xs"
                />
                <div
                  className={`min-w-0 max-w-[82%] rounded-xl border border-[var(--border)] px-3 py-2 ${own ? "bg-[var(--brand-soft)]" : "bg-[var(--card)]"}`}
                >
                  {message.reply_to_id && !message.deleted_at && (
                    <blockquote className="mb-2 border-l-2 border-[var(--brand)] pl-2 text-xs text-[var(--muted)]">
                      {quote?.deleted_at
                        ? "Deleted message"
                        : (quote?.body.slice(0, 250) ?? "Earlier message")}
                    </blockquote>
                  )}
                  <p className="whitespace-pre-wrap break-words text-sm">
                    {message.deleted_at ? (
                      <em>This message was deleted</em>
                    ) : (
                      message.body !== "[Attachment]" && (
                        <LinkifiedMessage text={message.body} />
                      )
                    )}
                  </p>
                  {!message.deleted_at &&
                    message.attachments?.map((attachment) => (
                      <ChatFile
                        key={attachment.id}
                        file={attachment}
                        messageId={message.id}
                        kind={target.kind}
                        threadId={info?.threadId ?? target.threadId}
                      />
                    ))}
                  <p className="mt-1 text-xs text-[var(--muted)]">
                    {own
                      ? "You"
                      : (message.author?.full_name ??
                        info?.title ??
                        "Other participant")}{" "}
                    ·{" "}
                    <time dateTime={message.created_at}>
                      {date(message.created_at)}
                    </time>
                    {message.edited_at && !message.deleted_at && " · edited"}
                    {own && (
                      <span
                        className={
                          message.read_at ? "ml-1 text-[var(--brand)]" : "ml-1"
                        }
                        aria-label={
                          message.read_at
                            ? "Read"
                            : message.delivered_at
                              ? "Delivered"
                              : "Sent"
                        }
                      >
                        {message.read_at || message.delivered_at ? "✓✓" : "✓"}
                      </span>
                    )}
                  </p>
                  {!message.deleted_at && (
                    <div className="mt-1 flex flex-wrap items-center gap-1">
                      {grouped.map((emoji) => (
                        <button
                          key={emoji}
                          type="button"
                          aria-pressed={message.reactions?.some(
                            (item) =>
                              item.user_id === info?.userId &&
                              item.emoji === emoji,
                          )}
                          disabled={!info?.canWrite}
                          className="rounded-full bg-[var(--canvas)] px-1.5 text-xs aria-pressed:ring-1 aria-pressed:ring-[var(--brand)]"
                          onClick={() =>
                            void changeMessage(message, "react", { emoji })
                          }
                        >
                          {emoji}{" "}
                          {
                            message.reactions?.filter(
                              (item) => item.emoji === emoji,
                            ).length
                          }
                        </button>
                      ))}
                      {info?.canWrite && (
                        <button
                          type="button"
                          aria-expanded={bubble === message.id}
                          className="rounded p-1 text-xs text-[var(--muted)] hover:bg-[var(--canvas)]"
                          onClick={() =>
                            setBubble(bubble === message.id ? null : message.id)
                          }
                        >
                          Message actions
                        </button>
                      )}
                    </div>
                  )}
                  {bubble === message.id &&
                    !message.deleted_at &&
                    info?.canWrite && (
                      <div className="mt-2 space-y-1">
                        <div className="flex flex-wrap gap-1">
                          {quickReactions.map((emoji) => (
                            <button
                              type="button"
                              key={emoji}
                              className="rounded p-1 hover:bg-[var(--canvas)]"
                              aria-label={`React ${emoji}`}
                              onClick={() => {
                                void changeMessage(message, "react", { emoji });
                                setBubble(null);
                              }}
                            >
                              {emoji}
                            </button>
                          ))}
                          <button
                            type="button"
                            aria-label="More reactions"
                            className="rounded px-2"
                            onClick={() =>
                              setPicker(
                                picker === message.id ? null : message.id,
                              )
                            }
                          >
                            +
                          </button>
                        </div>
                        {picker === message.id && (
                          <EmojiPicker
                            onPick={(emoji) => {
                              void changeMessage(message, "react", { emoji });
                              setPicker(null);
                              setBubble(null);
                            }}
                          />
                        )}
                        <div className="flex flex-wrap gap-1">
                          <Button
                            size="sm"
                            type="button"
                            variant="ghost"
                            onClick={() => {
                              setReply(message);
                              setEditing(undefined);
                              setBubble(null);
                              textarea.current?.focus();
                            }}
                          >
                            Reply
                          </Button>
                          {own && (
                            <>
                              {message.body !== "[Attachment]" && (
                                <Button
                                  size="sm"
                                  type="button"
                                  variant="ghost"
                                  onClick={() => {
                                    setEditing(message);
                                    setReply(undefined);
                                    setFile(undefined);
                                    setBody(message.body);
                                    setBubble(null);
                                    textarea.current?.focus();
                                  }}
                                >
                                  Edit
                                </Button>
                              )}
                              <Button
                                size="sm"
                                type="button"
                                variant="ghost"
                                onClick={() => {
                                  if (
                                    window.confirm(
                                      "Delete this message for everyone?",
                                    )
                                  )
                                    void changeMessage(message, "delete");
                                }}
                              >
                                Delete
                              </Button>
                            </>
                          )}
                        </div>
                      </div>
                    )}
                </div>
              </div>
            </Fragment>
          );
        })}
        {outbox.map((item) => (
          <div
            key={item.id}
            className="ml-auto max-w-[88%] rounded-xl border border-[var(--border)] bg-[var(--brand-soft)] px-3 py-2"
          >
            <p className="whitespace-pre-wrap break-words text-sm">
              <LinkifiedMessage text={item.body} />
              {item.file && <span>{item.file.name}</span>}
            </p>
            <div className="mt-1 flex items-center gap-2 text-xs text-[var(--muted)]">
              <span role="status">
                {item.state === "sending"
                  ? item.file
                    ? `Uploading… ${item.progress ?? 0}%`
                    : "Sending…"
                  : (item.error ?? "Could not send")}
              </span>
              {item.state === "failed" && (
                <button
                  type="button"
                  className="font-semibold text-[var(--brand-dark)]"
                  onClick={() => void send(item)}
                >
                  Retry
                </button>
              )}
            </div>
          </div>
        ))}
        {typing && (
          <p className="inline-block rounded-lg bg-[var(--card)] px-3 py-2 text-xs text-[var(--muted)]">
            Typing…
          </p>
        )}
      </div>
      {jump && (
        <Button
          className="mx-auto my-1"
          type="button"
          variant="outline"
          size="sm"
          onClick={() => {
            list.current?.scrollTo({ top: list.current.scrollHeight });
            setJump(false);
            void markVisible();
          }}
        >
          Jump to latest
        </Button>
      )}
      {info?.canWrite && (
        <form
          onSubmit={submit}
          className="shrink-0 space-y-2 border-t border-[var(--border)] p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]"
          onDragOver={(event) => {
            if (!editing) event.preventDefault();
          }}
          onDrop={(event) => {
            event.preventDefault();
            if (!editing) chooseFile(event.dataTransfer.files[0]);
          }}
        >
          {(reply || editing) && (
            <div className="flex justify-between gap-1 rounded border border-[var(--border)] p-2 text-xs">
              <span>
                {editing
                  ? "Editing message"
                  : `Replying to: ${reply?.body.slice(0, 90)}`}
              </span>
              <button
                type="button"
                onClick={() => {
                  setReply(undefined);
                  if (editing) setBody("");
                  setEditing(undefined);
                }}
              >
                Cancel
              </button>
            </div>
          )}
          {file && (
            <div className="flex items-center gap-2 rounded bg-[var(--canvas)] p-2 text-xs">
              {filePreview && (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={filePreview}
                  alt=""
                  className="size-12 rounded object-cover"
                />
              )}
              <span className="break-all">{file.name}</span>
              <button
                type="button"
                className="ml-auto px-1"
                onClick={() => setFile(undefined)}
              >
                Remove
              </button>
            </div>
          )}
          {menu && (
            <div className="flex gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  if (uploadInput.current) {
                    uploadInput.current.accept = ".pdf,.docx,.xlsx,.csv,.txt";
                    uploadInput.current.click();
                  }
                }}
              >
                Document
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  if (uploadInput.current) {
                    uploadInput.current.accept = ".png,.jpg,.jpeg,.webp,.gif";
                    uploadInput.current.click();
                  }
                }}
              >
                Photo / Image
              </Button>
            </div>
          )}
          {picker === "composer" && (
            <EmojiPicker
              onPick={(value) => {
                setBody((text) => text + value);
                setPicker(null);
                textarea.current?.focus();
              }}
            />
          )}
          <div className="flex items-end gap-1.5">
            <input
              ref={uploadInput}
              type="file"
              hidden
              onChange={(event) => {
                chooseFile(event.target.files?.[0]);
                event.target.value = "";
              }}
            />
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="Add attachment"
              aria-expanded={menu}
              disabled={!!editing}
              onClick={() => setMenu(!menu)}
            >
              <Plus size={17} />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="Pick emoji"
              onClick={() =>
                setPicker(picker === "composer" ? null : "composer")
              }
            >
              <Smile size={17} />
            </Button>
            {!!userId && !editing && (
              <QuickReplies
                userId={userId}
                url={request?.live_url ?? request?.placement_page_url}
                request={request?.request_code ?? target.requestInfo?.code}
                insert={(template) => {
                  const next = (body ? body + "\n" + template : template).slice(
                    0,
                    5000,
                  );
                  setBody(next);
                  onDraft?.(next);
                  requestAnimationFrame(() => textarea.current?.focus());
                }}
              />
            )}
            <Textarea
              ref={textarea}
              className="min-h-12 resize-y"
              style={
                {
                  fieldSizing: "content",
                  maxHeight: "7rem",
                } as React.CSSProperties
              }
              onPaste={(event) => {
                if (editing) return;
                const image = [...event.clipboardData.files].find((candidate) =>
                  candidate.type.startsWith("image/"),
                );
                if (image) {
                  event.preventDefault();
                  chooseFile(image);
                }
              }}
              maxLength={5000}
              rows={2}
              aria-label="Message"
              placeholder="Write a message…"
              value={body}
              onChange={(event) => {
                setBody(event.target.value);
                onDraft?.(event.target.value);
                if (
                  userId &&
                  event.target.value.trim() &&
                  Date.now() - lastTyping.current > 2500
                ) {
                  lastTyping.current = Date.now();
                  void privateChannel.current?.send({
                    type: "broadcast",
                    event: "typing",
                    payload: { userId },
                  });
                }
              }}
              onKeyDown={(event) => {
                if (
                  event.key === "Enter" &&
                  !event.shiftKey &&
                  !event.nativeEvent.isComposing
                ) {
                  event.preventDefault();
                  if (!event.repeat) event.currentTarget.form?.requestSubmit();
                }
              }}
            />
            <Button
              type="submit"
              disabled={!body.trim() && !file}
              aria-label={editing ? "Save message" : "Send message"}
            >
              <Send size={15} aria-hidden />
              <span className="hidden sm:inline">
                {editing ? "Save" : "Send"}
              </span>
            </Button>
          </div>
        </form>
      )}
      {info && !info.canWrite && (
        <p className="border-t border-[var(--border)] p-3 text-sm text-[var(--muted)]">
          You can read this conversation. Your admin has disabled replies.
        </p>
      )}
    </>
  );
}
