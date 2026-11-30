"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { requestJson, RequestError } from "@/lib/request-json";
import {
  chatPageSize,
  chatPollDelay,
  mergeChatMessages,
  type ChatAuthor,
  type ChatMessage,
  type ChatReads,
} from "./chat";
import { useChatInbox } from "./chat-provider";
import { fitChatPhotoBatch, type ChatPhotoDraft } from "./chat-photo";
import { imageExtension } from "@/lib/encode-image";

export interface ChatOutgoing {
  clientId: string;
  body: string;
  /** Photos being sent, shown from their local copies. */
  photos: ChatPhotoDraft[];
  status: "sending" | "failed";
  error?: string;
}
/** Local previews are released once the server's copy has taken over. */
const release = (photos: ChatPhotoDraft[], delay = 0) => {
  if (photos.length)
    window.setTimeout(() => {
      for (const photo of photos) URL.revokeObjectURL(photo.url);
    }, delay);
};
interface PageBody {
  lastSeq: number;
  messages: ChatMessage[];
  reads: ChatReads;
  authors?: Record<string, ChatAuthor>;
}
const isPage = (v: unknown): v is PageBody =>
  Boolean(
    v &&
    typeof v === "object" &&
    "messages" in v &&
    Array.isArray(v.messages) &&
    "reads" in v,
  );

/**
 * One open conversation: first page, catch-up after each doorbell, slow
 * re-reads as a safety net (every 4 s without the doorbell), optimistic
 * sending with retries that reuse the same client ID.
 */
export function useChatThread(studentId: string) {
  const { listen, markSeen, refresh, live } = useChatInbox();
  const base = `/api/chat/${encodeURIComponent(studentId)}`;
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [outgoing, setOutgoing] = useState<ChatOutgoing[]>([]);
  const [reads, setReads] = useState<ChatReads>({
    mine: 0,
    student: 0,
    team: 0,
  });
  const [authors, setAuthors] = useState<Record<string, ChatAuthor>>({});
  const [loading, setLoading] = useState(true);
  const [olderLoading, setOlderLoading] = useState(false);
  const [hasOlder, setHasOlder] = useState(false);
  const [error, setError] = useState("");
  const [authRequired, setAuthRequired] = useState(false);
  const lastSeq = useRef(0);
  const syncing = useRef(false);
  const again = useRef(false);
  const ready = useRef(false);

  const apply = useCallback((page: PageBody) => {
    setMessages((current) => mergeChatMessages(current, page.messages));
    setReads(page.reads);
    if (page.authors) setAuthors((a) => ({ ...a, ...page.authors }));
    lastSeq.current = Math.max(
      lastSeq.current,
      ...page.messages.map((m) => m.seq),
    );
  }, []);
  const fail = useCallback((e: unknown) => {
    setAuthRequired(e instanceof RequestError && e.status === 401);
    setError((e as Error).message);
  }, []);

  /** Everything after the last number seen; one read at a time. */
  const sync = useCallback(async () => {
    if (!ready.current) return;
    if (syncing.current) {
      again.current = true;
      return;
    }
    syncing.current = true;
    try {
      // A doorbell during a read asks for one more read after it.
      do {
        again.current = false;
        try {
          for (let round = 0; round < 10; round++) {
            const page = await requestJson(
              `${base}?after=${lastSeq.current}`,
              {},
              fetch,
              15_000,
            );
            if (!isPage(page)) throw new Error("Risposta non leggibile.");
            apply(page);
            // Pages hold up to 200 messages: keep reading after a long absence.
            if (page.messages.length < 200 || lastSeq.current >= page.lastSeq)
              break;
          }
          setError("");
          setAuthRequired(false);
        } catch (e) {
          fail(e);
          break;
        }
      } while (again.current);
    } finally {
      syncing.current = false;
    }
  }, [base, apply, fail]);

  // First page.
  useEffect(() => {
    let cancelled = false;
    ready.current = false;
    lastSeq.current = 0;
    setMessages([]);
    setHasOlder(false);
    setOutgoing([]);
    setLoading(true);
    requestJson(base, {}, fetch, 15_000)
      .then((page) => {
        if (cancelled) return;
        if (!isPage(page)) throw new Error("Risposta non leggibile.");
        apply(page);
        // A full page may hide older messages; a shorter one is all there is.
        setHasOlder(
          page.messages.length >= chatPageSize && page.messages[0]!.seq > 1,
        );
        ready.current = true;
        setError("");
      })
      .catch((e) => !cancelled && fail(e))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [base, apply, fail]);

  // Doorbell for this conversation, or a reconnection.
  useEffect(
    () =>
      listen((ring) => {
        if (ring.event === "resync" || ring.studentId === studentId)
          void sync();
      }),
    [listen, studentId, sync],
  );

  // Safety net: quick without the doorbell, slow with it; at once when the
  // page is visible again or the network is back.
  useEffect(() => {
    const tick = () => {
      if (document.visibilityState === "visible" && navigator.onLine)
        void sync();
    };
    const interval = window.setInterval(tick, chatPollDelay(live));
    const visible = () => {
      if (document.visibilityState === "visible") tick();
    };
    document.addEventListener("visibilitychange", visible);
    window.addEventListener("online", tick);
    window.addEventListener("focus", tick);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", visible);
      window.removeEventListener("online", tick);
      window.removeEventListener("focus", tick);
    };
  }, [live, sync]);

  const deliver = useCallback(
    async (clientId: string, body: string, photos: ChatPhotoDraft[]) => {
      setOutgoing((list) =>
        list.map((o) =>
          o.clientId === clientId
            ? { ...o, status: "sending", error: undefined }
            : o,
        ),
      );
      try {
        let init: RequestInit;
        const hasPhotos = photos.length > 0;
        if (hasPhotos) {
          const form = new FormData();
          for (const photo of await fitChatPhotoBatch(photos)) {
            form.append(
              "file",
              photo.blob,
              `foto.${imageExtension(photo.blob.type)}`,
            );
            form.append("width", String(photo.width));
            form.append("height", String(photo.height));
          }
          form.set("clientId", clientId);
          form.set("text", body);
          init = { method: "POST", body: form };
        } else
          init = {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ clientId, text: body }),
          };
        const data = (await requestJson(
          hasPhotos ? `${base}/foto` : base,
          init,
          fetch,
          hasPhotos ? 90_000 : 20_000,
        )) as {
          message?: ChatMessage;
          authors?: Record<string, ChatAuthor>;
        };
        if (!data.message) throw new Error("Risposta non leggibile.");
        const message = data.message;
        setMessages((current) => mergeChatMessages(current, [message]));
        if (data.authors) setAuthors((a) => ({ ...a, ...data.authors }));
        setOutgoing((list) => list.filter((o) => o.clientId !== clientId));
        release(photos, 10_000);
        // Sending means having read up to here.
        setReads((r) => ({ ...r, mine: Math.max(r.mine, message.seq) }));
        markSeen(studentId, message.seq);
        // Anything that arrived just before is read in order.
        if (message.seq > lastSeq.current + 1) void sync();
        else lastSeq.current = Math.max(lastSeq.current, message.seq);
        setAuthRequired(false);
        return true;
      } catch (e) {
        setAuthRequired(e instanceof RequestError && e.status === 401);
        setOutgoing((list) =>
          list.map((o) =>
            o.clientId === clientId
              ? { ...o, status: "failed", error: (e as Error).message }
              : o,
          ),
        );
        return false;
      }
    },
    [base, markSeen, studentId, sync],
  );
  const send = useCallback(
    (body: string, photos: ChatPhotoDraft[] = []) => {
      const clientId = crypto.randomUUID();
      setOutgoing((list) => [
        ...list,
        { clientId, body, photos, status: "sending" },
      ]);
      return deliver(clientId, body, photos);
    },
    [deliver],
  );
  /** Same client ID: if the first attempt was saved, no duplicate. */
  const retry = useCallback(
    (clientId: string) => {
      const item = outgoing.find((o) => o.clientId === clientId);
      if (item && item.status === "failed")
        void deliver(clientId, item.body, item.photos);
    },
    [outgoing, deliver],
  );
  const discard = useCallback((clientId: string) => {
    setOutgoing((list) => {
      release(list.find((o) => o.clientId === clientId)?.photos ?? []);
      return list.filter((o) => o.clientId !== clientId);
    });
  }, []);
  /** A message's attachment, served by the chat API after the access check. */
  const photoUrl = useCallback(
    (messageId: string, index = 0) =>
      `${base}/foto/${encodeURIComponent(messageId)}${index ? `?index=${index}` : ""}`,
    [base],
  );

  const loadOlder = useCallback(async () => {
    const first = messages[0]?.seq;
    if (!first || first <= 1 || olderLoading) return;
    setOlderLoading(true);
    try {
      const page = await requestJson(
        `${base}?before=${first}`,
        {},
        fetch,
        15_000,
      );
      if (!isPage(page)) throw new Error("Risposta non leggibile.");
      setMessages((current) => mergeChatMessages(current, page.messages));
      setHasOlder(
        page.messages.length >= chatPageSize && page.messages[0]!.seq > 1,
      );
      if (page.authors) setAuthors((a) => ({ ...a, ...page.authors }));
    } catch (e) {
      fail(e);
    } finally {
      setOlderLoading(false);
    }
  }, [base, messages, olderLoading, fail]);

  const markingRef = useRef(0);
  /** Marks read up to the last message, once per new number. */
  const markRead = useCallback(() => {
    const seq = lastSeq.current;
    if (!seq || seq <= reads.mine || markingRef.current >= seq) return;
    markingRef.current = seq;
    markSeen(studentId, seq);
    setReads((r) => ({ ...r, mine: Math.max(r.mine, seq) }));
    requestJson(
      `${base}/letto`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ seq }),
      },
      fetch,
      15_000,
    )
      .then(() => refresh())
      .catch(() => {
        // Tried again with the next message or visit.
        markingRef.current = 0;
      });
  }, [base, markSeen, refresh, reads.mine, studentId]);

  return {
    messages,
    outgoing,
    reads,
    authors,
    loading,
    olderLoading,
    hasOlder,
    error,
    authRequired,
    live,
    send,
    retry,
    discard,
    photoUrl,
    loadOlder,
    markRead,
  };
}
export type ChatThread = ReturnType<typeof useChatThread>;
