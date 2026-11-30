"use client";

import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { createClient } from "@/lib/supabase/client";
import { defaults, type WorkflowPreferences } from "@/lib/workflow-preferences";
import { useToast } from "@/components/app/toast";

export const chatChanged = "collabio:chat-changed";
export const chatSync = "collabio:chat-sync";
export const chatRead = "collabio:chat-read";
export const preferenceChanged = "collabio:preferences-changed";

export type ChatEvent = {
  table: "request_comments" | "direct_chat_messages" | "message_reactions";
  inserted: boolean;
  row: Record<string, unknown>;
};

const Context = createContext({ preferences: defaults, total: 0 });
export function useChatRealtime() {
  return useContext(Context);
}

export function ChatRealtime({
  userId,
  children,
}: {
  userId: string;
  children: ReactNode;
}) {
  const [preferences, setPreferences] = useState(defaults);
  const [total, setTotal] = useState(0);
  const prefs = useRef<WorkflowPreferences>(defaults);
  const audio = useRef<AudioContext | null>(null);
  const notify = useToast();

  useEffect(() => {
    const client = createClient();
    let stopped = false;
    let latestFetch = 0;
    let lastActivity = Date.now();
    let lastHeartbeat = 0;
    let debounce: ReturnType<typeof setTimeout>;
    let deliveryTimer: ReturnType<typeof setTimeout>;
    const deliveries = new Map<
      string,
      { kind: string; threadId: string; id: string }
    >();

    async function recount() {
      if (stopped) return;
      const id = ++latestFetch;
      try {
        const response = await fetch("/api/chat-preferences", {
          cache: "no-store",
        });
        const data = await response.json();
        if (!response.ok || stopped || id !== latestFetch) return;
        const next = { ...defaults, ...data.preferences };
        prefs.current = next;
        setPreferences(next);
        setTotal(data.total);
      } catch {
        /* A reconnect or the safety refresh will retry. */
      }
    }

    function sync() {
      window.dispatchEvent(new Event(chatSync));
      clearTimeout(debounce);
      debounce = setTimeout(() => void recount(), 300);
    }

    function heartbeat(force = false) {
      if (
        (!force && document.hidden) ||
        Date.now() - lastActivity > 120000 ||
        Date.now() - lastHeartbeat < 45000
      )
        return;
      lastHeartbeat = Date.now();
      void fetch("/api/chat-preferences", {
        method: "POST",
        keepalive: true,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "heartbeat" }),
      }).catch(() => {});
    }
    function activity() {
      lastActivity = Date.now();
      heartbeat();
      if (
        prefs.current.chat_sound &&
        !audio.current &&
        typeof AudioContext !== "undefined"
      ) {
        try {
          audio.current = new AudioContext();
        } catch {
          /* Sound is optional. */
        }
      }
      if (audio.current?.state === "suspended")
        void audio.current.resume().catch(() => {});
    }
    function tone() {
      const context = audio.current;
      if (!prefs.current.chat_sound || context?.state !== "running") return;
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      gain.gain.setValueAtTime(0.05, context.currentTime);
      gain.gain.exponentialRampToValueAtTime(
        0.0001,
        context.currentTime + 0.13,
      );
      oscillator.frequency.value = 560;
      oscillator.connect(gain).connect(context.destination);
      oscillator.start();
      oscillator.stop(context.currentTime + 0.14);
    }

    function visibility() {
      if (document.hidden) {
        heartbeat(true);
        return;
      }
      activity();
      sync();
    }
    function pageHide() {
      heartbeat(true);
    }

    function changed(event: ChatEvent) {
      const { table, row, inserted } = event;
      window.dispatchEvent(new CustomEvent(chatChanged, { detail: event }));
      if (
        table === "message_reactions" ||
        !inserted ||
        row.author_id === userId
      )
        return;
      const id = typeof row.id === "string" ? row.id : "";
      const thread =
        table === "request_comments"
          ? row.request_id
          : row.admin_id === userId
            ? row.partner_id
            : row.admin_id;
      if (id && typeof thread === "string") {
        const kind = table === "request_comments" ? "request" : "direct";
        deliveries.set(`${kind}:${thread}`, { kind, threadId: thread, id });
        clearTimeout(deliveryTimer);
        deliveryTimer = setTimeout(() => {
          const items = [...deliveries.values()];
          deliveries.clear();
          for (const item of items)
            void fetch("/api/chats", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ ...item, action: "delivered" }),
            }).catch(() => {});
        }, 250);
      }
      setTotal((value) => value + 1);
      if (
        document.hidden &&
        prefs.current.browser_notifications &&
        typeof Notification !== "undefined" &&
        Notification.permission === "granted"
      ) {
        try {
          new Notification("Collabio", { body: "New chat message" });
        } catch {
          /* Platform does not support foreground notifications. */
        }
      } else if (
        !document.hidden &&
        !document.querySelector("[data-collabio-chat-thread]")
      ) {
        notify("New chat message.");
      }
      tone();
      sync();
    }
    const channel = client.channel(`collabio-changes-${userId}`, {
      config: { private: true },
    });
    for (const table of [
      "request_comments",
      "direct_chat_messages",
      "message_reactions",
    ] as const) {
      for (const event of ["INSERT", "UPDATE"] as const) {
        channel.on(
          "postgres_changes",
          { event, schema: "public", table },
          (payload) =>
            changed({ table, inserted: event === "INSERT", row: payload.new }),
        );
      }
    }
    channel.on(
      "postgres_changes",
      {
        event: "INSERT",
        schema: "public",
        table: "notifications",
        filter: `recipient_id=eq.${userId}`,
      },
      () => window.dispatchEvent(new Event("collabio:notifications-changed")),
    );
    channel.subscribe((status) => {
      if (status === "SUBSCRIBED") sync();
    });
    void recount();
    heartbeat();
    const timer = window.setInterval(() => {
      if (!document.hidden) {
        heartbeat();
        sync();
      }
    }, 60000);
    for (const event of ["pointerdown", "keydown"] as const)
      window.addEventListener(event, activity);
    window.addEventListener("pagehide", pageHide);
    window.addEventListener(chatRead, sync);
    window.addEventListener(preferenceChanged, sync);
    document.addEventListener("visibilitychange", visibility);
    return () => {
      stopped = true;
      void client.removeChannel(channel);
      window.clearInterval(timer);
      clearTimeout(debounce);
      clearTimeout(deliveryTimer);
      for (const event of ["pointerdown", "keydown"] as const)
        window.removeEventListener(event, activity);
      window.removeEventListener("pagehide", pageHide);
      window.removeEventListener(chatRead, sync);
      window.removeEventListener(preferenceChanged, sync);
      document.removeEventListener("visibilitychange", visibility);
    };
  }, [userId, notify]);

  return (
    <Context.Provider value={{ preferences, total }}>
      {children}
    </Context.Provider>
  );
}
