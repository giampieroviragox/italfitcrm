"use client";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { createBrowserSessionClient } from "@/lib/supabase/client";
import { requestJson } from "@/lib/request-json";
import {
  chatInboxTopic,
  isChatRing,
  type ChatInboxEntry,
  type ChatRing,
  type ChatRingEvent,
} from "./chat";

/**
 * One doorbell per signed-in account (docs/chat.md). The private Realtime
 * channel "inbox:<user id>" only says that a conversation changed; the
 * messages are always read from our API, which checks access again.
 */
type RingListener = (
  ring: ChatRing & { event: ChatRingEvent | "resync" },
) => void;
interface ChatInboxValue {
  enabled: boolean;
  /** The doorbell is connected: conversations can poll slowly. */
  live: boolean;
  conversations: ChatInboxEntry[];
  unread: number;
  loaded: boolean;
  refresh: () => void;
  /** Called on every doorbell, and with "resync" after a reconnection. */
  listen: (listener: RingListener) => () => void;
  /** Local update after reading, before the server confirms it. */
  markSeen: (studentId: string, seq: number) => void;
}
const disabled: ChatInboxValue = {
  enabled: false,
  live: false,
  conversations: [],
  unread: 0,
  loaded: true,
  refresh: () => undefined,
  listen: () => () => undefined,
  markSeen: () => undefined,
};
const ChatInboxContext = createContext<ChatInboxValue>(disabled);
export const useChatInbox = () => useContext(ChatInboxContext);

function parseInbox(value: unknown): ChatInboxEntry[] {
  const list =
    value && typeof value === "object" && "conversations" in value
      ? value.conversations
      : undefined;
  return Array.isArray(list) ? (list as ChatInboxEntry[]) : [];
}

export function ChatProvider({
  userId,
  children,
}: {
  /** Auth user of the session, from the server; undefined disables chat. */
  userId?: string;
  children: React.ReactNode;
}) {
  const [live, setLive] = useState(false);
  const [conversations, setConversations] = useState<ChatInboxEntry[]>([]);
  const [loaded, setLoaded] = useState(false);
  const listeners = useRef(new Set<RingListener>());
  const inFlight = useRef(false);
  const again = useRef(false);
  const timer = useRef<number | undefined>(undefined);

  /** One read at a time; a request during a read runs once more after it. */
  const load = useCallback(async () => {
    if (!userId) return;
    if (inFlight.current) {
      again.current = true;
      return;
    }
    inFlight.current = true;
    try {
      do {
        again.current = false;
        try {
          const data = await requestJson("/api/chat", {}, fetch, 15_000);
          setConversations(parseInbox(data));
          setLoaded(true);
        } catch {
          // The badge is not critical: the next doorbell or poll retries.
        }
      } while (again.current);
    } finally {
      inFlight.current = false;
    }
  }, [userId]);
  // Doorbells often come in bursts (message + read): one read for all.
  const refresh = useCallback(() => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(load, 250);
  }, [load]);

  useEffect(() => {
    if (!userId) return;
    load();
    const supabase = createBrowserSessionClient();
    let cancelled = false;
    let wasLive = false;
    const emit: RingListener = (ring) =>
      listeners.current.forEach((listener) => listener(ring));
    const channel = supabase.channel(chatInboxTopic(userId), {
      config: { private: true },
    });
    const onRing =
      (event: ChatRingEvent) => (message: { payload?: unknown }) => {
        if (!isChatRing(message.payload)) return;
        emit({ ...message.payload, event });
        refresh();
      };
    channel
      .on("broadcast", { event: "message" }, onRing("message"))
      .on("broadcast", { event: "read" }, onRing("read"));
    // The private channel needs the session token before joining; the
    // client keeps it fresh afterwards and rejoins after network errors.
    void supabase.realtime.setAuth().then(() => {
      if (cancelled) return;
      channel.subscribe((status) => {
        const now = status === "SUBSCRIBED";
        setLive(now);
        // Anything rung while disconnected is caught up by reading again.
        if (now && !wasLive) {
          emit({ studentId: "", seq: 0, event: "resync" });
          refresh();
        }
        wasLive = now;
      });
    });
    return () => {
      cancelled = true;
      setLive(false);
      void supabase.removeChannel(channel);
    };
  }, [userId, load, refresh]);

  // Safety net for the badge; conversations have their own, faster one.
  useEffect(() => {
    if (!userId) return;
    const tick = () => {
      if (document.visibilityState === "visible" && navigator.onLine) load();
    };
    const interval = window.setInterval(tick, live ? 120_000 : 20_000);
    const visible = () => {
      if (document.visibilityState === "visible") tick();
    };
    document.addEventListener("visibilitychange", visible);
    window.addEventListener("online", tick);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", visible);
      window.removeEventListener("online", tick);
    };
  }, [userId, live, load]);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  const listen = useCallback((listener: RingListener) => {
    listeners.current.add(listener);
    return () => {
      listeners.current.delete(listener);
    };
  }, []);
  const markSeen = useCallback((studentId: string, seq: number) => {
    setConversations((list) =>
      list.map((c) =>
        c.studentId === studentId && seq >= c.readSeq
          ? { ...c, readSeq: seq, unread: seq >= c.lastSeq ? 0 : c.unread }
          : c,
      ),
    );
  }, []);

  const value = useMemo<ChatInboxValue>(
    () =>
      userId
        ? {
            enabled: true,
            live,
            conversations,
            unread: conversations.reduce((sum, c) => sum + c.unread, 0),
            loaded,
            refresh,
            listen,
            markSeen,
          }
        : disabled,
    [userId, live, conversations, loaded, refresh, listen, markSeen],
  );
  return (
    <ChatInboxContext.Provider value={value}>
      {children}
    </ChatInboxContext.Provider>
  );
}
