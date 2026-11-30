"use client";
import Link from "next/link";
import { Fragment, useEffect, useLayoutEffect, useRef, useState } from "react";
import { AlertCircle, ArrowUp, Check, CheckCheck, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  chatAuthorKey,
  chatMaxLength,
  type ChatAuthor,
  type ChatAuthorKind,
  type ChatMessage,
} from "./chat";
import type { ChatThread } from "./use-chat-thread";

const zone = "Europe/Rome";
const dayKey = (iso: string) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: zone }).format(new Date(iso));
const time = (iso: string) =>
  new Intl.DateTimeFormat("it-IT", {
    timeZone: zone,
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(iso));
function dayLabel(iso: string) {
  const key = dayKey(iso);
  const today = dayKey(new Date().toISOString());
  const yesterday = dayKey(new Date(Date.now() - 86_400_000).toISOString());
  if (key === today) return "Oggi";
  if (key === yesterday) return "Ieri";
  return new Intl.DateTimeFormat("it-IT", {
    timeZone: zone,
    weekday: "long",
    day: "numeric",
    month: "long",
  }).format(new Date(iso));
}

/** Text with clickable web links; never HTML. */
function MessageText({ body }: { body: string }) {
  const parts = body.split(/(https?:\/\/[^\s<>"]+[^\s<>".,;:!?)\]])/g);
  return (
    <>
      {parts.map((part, i) =>
        i % 2 === 1 ? (
          <a
            key={i}
            href={part}
            target="_blank"
            rel="noopener noreferrer"
            className="break-all underline underline-offset-2"
          >
            {part}
          </a>
        ) : (
          <Fragment key={i}>{part}</Fragment>
        ),
      )}
    </>
  );
}

export function ChatAvatar({
  author,
  className,
}: {
  author?: ChatAuthor;
  className?: string;
}) {
  const name = author?.name ?? "";
  const initials =
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((s) => s[0]?.toUpperCase())
      .join("") || "TI";
  return author?.avatarUrl ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={author.avatarUrl}
      alt=""
      className={cn("size-8 shrink-0 rounded-full object-cover", className)}
    />
  ) : (
    <span
      aria-hidden
      className={cn(
        "flex size-8 shrink-0 items-center justify-center rounded-full bg-muted text-[11px] font-bold text-[var(--workspace-accent)]",
        className,
      )}
    >
      {initials}
    </span>
  );
}

/**
 * A conversation: messages by day, read receipts for one's own messages,
 * composer with Invio to send and Maiusc+Invio for a new line.
 */
export function ChatConversation({
  thread,
  viewer,
  counterpart,
  emptyText,
  className,
}: {
  thread: ChatThread;
  /** Who is reading: decides which receipt applies. */
  viewer: ChatAuthorKind;
  /** Shown in "Letto da …" for the team. */
  counterpart?: string;
  emptyText: string;
  className?: string;
}) {
  const list = useRef<HTMLDivElement>(null);
  const stick = useRef(true);
  const previousHeight = useRef(0);
  const firstSeq = thread.messages[0]?.seq;
  const lastSeq = thread.messages.at(-1)?.seq ?? 0;
  const [announce, setAnnounce] = useState("");
  const announced = useRef(0);

  // Stay at the bottom while reading the latest; keep the position when
  // older messages are added on top.
  useLayoutEffect(() => {
    const el = list.current;
    if (!el) return;
    if (previousHeight.current && el.scrollTop < 40 && !stick.current)
      el.scrollTop += el.scrollHeight - previousHeight.current;
    else if (stick.current) el.scrollTop = el.scrollHeight;
    previousHeight.current = el.scrollHeight;
  }, [thread.messages, thread.outgoing, firstSeq]);

  // Read when the latest message is visible and the page is in front.
  const { markRead } = thread;
  useEffect(() => {
    const read = () => {
      if (
        document.visibilityState === "visible" &&
        document.hasFocus() &&
        stick.current
      )
        markRead();
    };
    read();
    window.addEventListener("focus", read);
    document.addEventListener("visibilitychange", read);
    return () => {
      window.removeEventListener("focus", read);
      document.removeEventListener("visibilitychange", read);
    };
  }, [lastSeq, markRead]);

  // Screen readers hear new messages from the other side.
  useEffect(() => {
    const last = thread.messages.at(-1);
    if (!last) return;
    if (announced.current && last.seq > announced.current && !last.mine) {
      const author =
        thread.authors[chatAuthorKey(last.authorKind, last.authorRecord)];
      setAnnounce(`Nuovo messaggio da ${author?.name ?? "Team Italfit"}`);
    }
    announced.current = last.seq;
  }, [thread.messages, thread.authors]);

  const lastMine = [...thread.messages].reverse().find((m) => m.mine);
  const readBy =
    viewer === "student" ? thread.reads.team : thread.reads.student;

  return (
    <section
      aria-label="Conversazione"
      className={cn(
        "flex min-h-0 flex-col overflow-hidden rounded-2xl border bg-card",
        className,
      )}
    >
      <div
        ref={list}
        onScroll={(e) => {
          const el = e.currentTarget;
          stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
          if (stick.current) markRead();
        }}
        className="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain px-3 py-4 sm:px-5"
      >
        {thread.hasOlder && (
          <div className="mb-3 flex justify-center">
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                stick.current = false;
                void thread.loadOlder();
              }}
              disabled={thread.olderLoading}
            >
              {thread.olderLoading ? "Caricamento…" : "Messaggi precedenti"}
            </Button>
          </div>
        )}
        {thread.loading ? (
          <p className="flex flex-1 items-center justify-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin" aria-hidden />
            Caricamento della conversazione…
          </p>
        ) : !thread.messages.length && !thread.outgoing.length ? (
          <p className="flex flex-1 items-center justify-center px-6 text-center text-sm text-balance text-muted-foreground">
            {emptyText}
          </p>
        ) : (
          // Few messages sit at the bottom, next to the composer.
          <ol className="mt-auto space-y-1.5">
            {thread.messages.map((m, i) => (
              <MessageRow
                key={m.seq}
                message={m}
                previous={thread.messages[i - 1]}
                author={
                  thread.authors[chatAuthorKey(m.authorKind, m.authorRecord)]
                }
                viewer={viewer}
                receipt={
                  m === lastMine
                    ? readBy >= m.seq
                      ? viewer === "student"
                        ? "Letto"
                        : `Letto${counterpart ? ` da ${counterpart}` : ""}`
                      : "Inviato"
                    : undefined
                }
              />
            ))}
            {thread.outgoing.map((o) => (
              <li key={o.clientId} className="flex flex-col items-end pt-1">
                <div
                  className={cn(
                    "max-w-[85%] rounded-2xl rounded-br-md px-3.5 py-2 text-[15px] leading-snug break-words whitespace-pre-wrap sm:max-w-[70%]",
                    o.status === "failed"
                      ? "border border-destructive/40 bg-destructive/10"
                      : "bg-primary/70 text-primary-foreground",
                  )}
                >
                  <MessageText body={o.body} />
                </div>
                {o.status === "sending" ? (
                  <span className="mt-1 flex items-center gap-1 text-[11px] text-muted-foreground">
                    <Loader2 className="size-3 animate-spin" aria-hidden />
                    Invio…
                  </span>
                ) : (
                  <span className="mt-1 flex flex-wrap items-center justify-end gap-x-2 text-[12px] text-destructive">
                    <AlertCircle className="size-3.5" aria-hidden />
                    {o.error ?? "Non inviato."}
                    <button
                      type="button"
                      className="font-semibold underline underline-offset-2"
                      onClick={() => thread.retry(o.clientId)}
                    >
                      Riprova
                    </button>
                    <button
                      type="button"
                      className="text-muted-foreground underline underline-offset-2"
                      onClick={() => thread.discard(o.clientId)}
                    >
                      Elimina
                    </button>
                  </span>
                )}
              </li>
            ))}
          </ol>
        )}
      </div>
      <p aria-live="polite" className="sr-only">
        {announce}
      </p>
      {(thread.error || !thread.live) && !thread.loading && (
        <p
          role={thread.error ? "alert" : "status"}
          className="border-t px-4 py-1.5 text-center text-[12px] text-muted-foreground"
        >
          {thread.error
            ? thread.error
            : "Connessione in tempo reale non disponibile: aggiorno ogni pochi secondi."}
          {thread.authRequired && (
            <>
              {" "}
              <Link href="/login" className="font-semibold underline">
                Accedi di nuovo
              </Link>
            </>
          )}
        </p>
      )}
      <Composer
        disabled={thread.loading}
        onSend={(text) => {
          stick.current = true;
          void thread.send(text);
        }}
      />
    </section>
  );
}

function MessageRow({
  message: m,
  previous,
  author,
  viewer,
  receipt,
}: {
  message: ChatMessage;
  previous?: ChatMessage;
  author?: ChatAuthor;
  viewer: ChatAuthorKind;
  receipt?: string;
}) {
  const newDay =
    !previous || dayKey(previous.createdAt) !== dayKey(m.createdAt);
  const sameAuthor =
    !newDay &&
    previous &&
    previous.authorKind === m.authorKind &&
    previous.authorRecord === m.authorRecord;
  // The team sees who wrote among colleagues; the student sees the coach.
  const showName = !m.mine && !sameAuthor;
  const label =
    m.mine || (viewer === "staff" && m.authorKind === "staff")
      ? m.mine
        ? "Tu"
        : author?.name
      : author?.name;
  return (
    <li>
      {newDay && (
        <p className="my-3 text-center text-[12px] font-semibold text-muted-foreground first-letter:uppercase">
          {dayLabel(m.createdAt)}
        </p>
      )}
      <div
        className={cn(
          "flex items-end gap-2",
          m.mine ? "justify-end" : "justify-start",
          !sameAuthor && "pt-1.5",
        )}
      >
        {!m.mine && (
          <span className={cn(sameAuthor && "invisible")}>
            <ChatAvatar author={author} />
          </span>
        )}
        <div
          className={cn(
            "flex max-w-[85%] flex-col sm:max-w-[70%]",
            m.mine ? "items-end" : "items-start",
          )}
        >
          {showName && (
            <span className="mb-0.5 px-1 text-[12px] font-semibold text-muted-foreground">
              {label ?? "Team Italfit"}
            </span>
          )}
          <div
            className={cn(
              "rounded-2xl px-3.5 py-2 text-[15px] leading-snug break-words whitespace-pre-wrap",
              m.mine
                ? "rounded-br-md bg-primary text-primary-foreground"
                : "rounded-bl-md bg-muted text-foreground",
            )}
          >
            <MessageText body={m.body} />
            <time
              dateTime={m.createdAt}
              className={cn(
                "ml-2 inline-block translate-y-0.5 text-[11px] tabular-nums",
                m.mine ? "opacity-70" : "text-muted-foreground",
              )}
            >
              {time(m.createdAt)}
            </time>
          </div>
          {receipt && (
            <span className="mt-1 flex items-center gap-1 px-1 text-[11px] text-muted-foreground">
              {receipt.startsWith("Letto") ? (
                <CheckCheck
                  className="size-3.5 text-[var(--workspace-accent)]"
                  aria-hidden
                />
              ) : (
                <Check className="size-3.5" aria-hidden />
              )}
              {receipt}
            </span>
          )}
        </div>
      </div>
    </li>
  );
}

function Composer({
  disabled,
  onSend,
}: {
  disabled: boolean;
  onSend: (text: string) => void;
}) {
  const [text, setText] = useState("");
  const area = useRef<HTMLTextAreaElement>(null);
  const trimmed = text.trim();
  const tooLong = trimmed.length > chatMaxLength;
  useLayoutEffect(() => {
    const el = area.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  }, [text]);
  const submit = () => {
    if (!trimmed || tooLong || disabled) return;
    onSend(trimmed);
    setText("");
    area.current?.focus();
  };
  const form = (
    <form
      // Above the home indicator when the app runs full screen.
      className="flex items-end gap-2 p-2.5 pb-[calc(0.625rem+env(safe-area-inset-bottom))] sm:p-3"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <label className="sr-only" htmlFor="chat-message">
        Messaggio
      </label>
      <textarea
        ref={area}
        id="chat-message"
        rows={1}
        value={text}
        maxLength={chatMaxLength + 200}
        placeholder="Scrivi un messaggio"
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          // On touch keyboards Invio is a new line; the button sends.
          if (
            e.key === "Enter" &&
            !e.shiftKey &&
            !e.nativeEvent.isComposing &&
            !window.matchMedia("(pointer: coarse)").matches
          ) {
            e.preventDefault();
            submit();
          }
        }}
        aria-describedby={tooLong ? "chat-message-error" : undefined}
        className="max-h-40 min-h-11 flex-1 resize-none rounded-xl border border-input bg-background px-3.5 py-2.5 text-[15px] leading-snug outline-none placeholder:text-muted-foreground focus-visible:border-[var(--border-focus)]"
      />
      <Button
        type="submit"
        size="icon"
        aria-label="Invia"
        disabled={!trimmed || tooLong || disabled}
        className="size-11 shrink-0 rounded-full"
      >
        <ArrowUp className="size-5" />
      </Button>
    </form>
  );
  return (
    <div className="border-t">
      {trimmed.length > chatMaxLength - 300 && (
        <p
          id="chat-message-error"
          role={tooLong ? "alert" : undefined}
          className={cn(
            "px-4 pt-2 text-right text-[12px] tabular-nums",
            tooLong ? "text-destructive" : "text-muted-foreground",
          )}
        >
          {tooLong
            ? `Il messaggio supera ${chatMaxLength.toLocaleString("it-IT")} caratteri.`
            : `${(chatMaxLength - trimmed.length).toLocaleString("it-IT")} caratteri rimasti`}
        </p>
      )}
      {form}
    </div>
  );
}
