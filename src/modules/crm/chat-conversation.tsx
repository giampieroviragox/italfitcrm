"use client";
import Link from "next/link";
import {
  Fragment,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  AlertCircle,
  ArrowUp,
  Check,
  CheckCheck,
  ImagePlus,
  Loader2,
  X,
} from "lucide-react";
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
import { prepareChatPhoto, type ChatPhotoDraft } from "./chat-photo";
import { photoAccept } from "@/lib/image-format";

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

/** A bubble with a photo is as wide as the photo: the caption wraps under it. */
const photoBubble = "w-[calc(min(16rem,62vw)+0.5rem)] p-1";

/** A photo inside a bubble, at its own proportions; opens full screen. */
function BubblePhoto({
  src,
  width,
  height,
  onOpen,
}: {
  src: string;
  width: number;
  height: number;
  onOpen?: () => void;
}) {
  const image = (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt="Foto"
      width={width}
      height={height}
      loading="lazy"
      // A tap opens the photo; it never starts dragging the image.
      draggable={false}
      style={{ aspectRatio: `${width} / ${height}` }}
      className="block h-auto max-h-80 w-[min(16rem,62vw)] rounded-xl bg-black/5 object-cover"
    />
  );
  return onOpen ? (
    <button
      type="button"
      onClick={onOpen}
      aria-label="Apri la foto"
      className="block rounded-xl focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] focus-visible:outline-none"
    >
      {image}
    </button>
  ) : (
    image
  );
}

/** Full-screen photo; Esc, the button or a tap outside closes it. */
function PhotoViewer({ src, onClose }: { src: string; onClose: () => void }) {
  const close = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    close.current?.focus();
    const key = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [onClose]);
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Foto"
      onClick={onClose}
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/90 p-4 pt-[calc(1rem+env(safe-area-inset-top))]"
    >
      <button
        ref={close}
        type="button"
        onClick={onClose}
        aria-label="Chiudi la foto"
        className="absolute top-[calc(0.75rem+env(safe-area-inset-top))] right-3 flex size-11 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20"
      >
        <X className="size-6" aria-hidden />
      </button>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={src}
        alt="Foto"
        onClick={(e) => e.stopPropagation()}
        className="max-h-full max-w-full rounded-lg object-contain"
      />
    </div>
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
  const [viewing, setViewing] = useState<string | null>(null);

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
    <ConversationBody
      className={className}
      disabled={thread.loading}
      onSend={(text, photo) => {
        stick.current = true;
        void thread.send(text, photo);
      }}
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
                photoSrc={m.photo ? thread.photoUrl(m.id) : undefined}
                onOpenPhoto={setViewing}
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
                    "max-w-[85%] rounded-2xl rounded-br-md text-[15px] leading-snug break-words whitespace-pre-wrap sm:max-w-[70%]",
                    o.photo ? photoBubble : "px-3.5 py-2",
                    o.status === "failed"
                      ? "border border-destructive/40 bg-destructive/10"
                      : "bg-primary/70 text-primary-foreground",
                  )}
                >
                  {o.photo && (
                    <BubblePhoto
                      src={o.photo.url}
                      width={o.photo.width}
                      height={o.photo.height}
                    />
                  )}
                  {o.body && (
                    <div className={cn(o.photo && "px-2.5 pt-1 pb-1")}>
                      <MessageText body={o.body} />
                    </div>
                  )}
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
      {viewing && (
        <PhotoViewer src={viewing} onClose={() => setViewing(null)} />
      )}
    </ConversationBody>
  );
}

function MessageRow({
  message: m,
  previous,
  author,
  photoSrc,
  onOpenPhoto,
  receipt,
}: {
  message: ChatMessage;
  previous?: ChatMessage;
  author?: ChatAuthor;
  photoSrc?: string;
  onOpenPhoto: (src: string) => void;
  receipt?: string;
}) {
  const newDay =
    !previous || dayKey(previous.createdAt) !== dayKey(m.createdAt);
  const sameAuthor =
    !newDay &&
    previous &&
    previous.authorKind === m.authorKind &&
    previous.authorRecord === m.authorRecord;
  // One-to-one like a messaging app: the student's own messages need no
  // name or photo. Team members do, since more than one can write.
  const team = !m.mine && m.authorKind === "staff";
  const showName = team && !sameAuthor;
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
        {team && (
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
              {author?.name ?? "Team Italfit"}
            </span>
          )}
          <div
            className={cn(
              "rounded-2xl text-[15px] leading-snug break-words whitespace-pre-wrap",
              photoSrc ? photoBubble : "px-3.5 py-2",
              m.mine
                ? "rounded-br-md bg-primary text-primary-foreground"
                : "rounded-bl-md bg-muted text-foreground",
            )}
          >
            {photoSrc && m.photo && (
              <BubblePhoto
                src={photoSrc}
                width={m.photo.width}
                height={m.photo.height}
                onOpen={() => onOpenPhoto(photoSrc)}
              />
            )}
            <div
              className={cn(
                photoSrc && "px-2.5 pt-1 pb-0.5",
                photoSrc && !m.body && "text-right",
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

function ConversationBody({
  children,
  className,
  disabled,
  onSend,
}: {
  children: ReactNode;
  className?: string;
  disabled: boolean;
  onSend: (text: string, photo?: ChatPhotoDraft) => void;
}) {
  const [text, setText] = useState("");
  const [photo, setPhoto] = useState<ChatPhotoDraft | null>(null);
  const [preparing, setPreparing] = useState(false);
  const [photoError, setPhotoError] = useState("");
  const [dragging, setDragging] = useState(false);
  const dragDepth = useRef(0);
  const draftRef = useRef<ChatPhotoDraft | null>(null);
  const preparation = useRef<symbol | null>(null);
  const area = useRef<HTMLTextAreaElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const trimmed = text.trim();
  const tooLong = trimmed.length > chatMaxLength;
  const canSend =
    (Boolean(trimmed) || Boolean(photo)) && !tooLong && !disabled && !preparing;
  useEffect(
    () => () => {
      preparation.current = null;
      if (draftRef.current) URL.revokeObjectURL(draftRef.current.url);
      draftRef.current = null;
    },
    [],
  );
  useLayoutEffect(() => {
    const el = area.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  }, [text]);
  const choose = async (file: File | undefined) => {
    if (!file || disabled || preparation.current) return;
    const attempt = Symbol();
    preparation.current = attempt;
    setPhotoError("");
    setPreparing(true);
    try {
      const draft = await prepareChatPhoto(file);
      if (preparation.current !== attempt) {
        URL.revokeObjectURL(draft.url);
        return;
      }
      if (draftRef.current) URL.revokeObjectURL(draftRef.current.url);
      draftRef.current = draft;
      setPhoto(draft);
      area.current?.focus();
    } catch (e) {
      if (preparation.current === attempt) setPhotoError((e as Error).message);
    } finally {
      if (preparation.current === attempt) {
        preparation.current = null;
        setPreparing(false);
      }
    }
  };
  const removePhoto = () => {
    if (draftRef.current) URL.revokeObjectURL(draftRef.current.url);
    draftRef.current = null;
    setPhoto(null);
  };
  const submit = () => {
    if (!canSend) return;
    // The thread owns the preview from here and releases it when sent.
    onSend(trimmed, photo ?? undefined);
    draftRef.current = null;
    setText("");
    setPhoto(null);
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
      <input
        ref={picker}
        type="file"
        accept={photoAccept}
        className="sr-only"
        tabIndex={-1}
        aria-hidden
        onChange={(e) => {
          void choose(e.target.files?.[0]);
          // The same file can be chosen again after removing it.
          e.target.value = "";
        }}
      />
      <Button
        type="button"
        variant="ghost"
        size="icon"
        aria-label="Invia una foto"
        disabled={disabled || preparing}
        onClick={() => picker.current?.click()}
        className="size-11 shrink-0 rounded-full text-muted-foreground hover:text-foreground"
      >
        {preparing ? (
          <Loader2 className="size-5 animate-spin" aria-hidden />
        ) : (
          <ImagePlus className="size-[22px]" aria-hidden />
        )}
      </Button>
      <label className="sr-only" htmlFor="chat-message">
        {photo ? "Didascalia" : "Messaggio"}
      </label>
      <textarea
        ref={area}
        id="chat-message"
        rows={1}
        value={text}
        maxLength={chatMaxLength + 200}
        placeholder={photo ? "Aggiungi una didascalia" : "Scrivi un messaggio"}
        onChange={(e) => setText(e.target.value)}
        onPaste={(e) => {
          // A screenshot pasted from the clipboard becomes the photo.
          const file = [...e.clipboardData.files].find(
            (f) =>
              f.type.startsWith("image/") || /\.(heic|heif)$/i.test(f.name),
          );
          if (file) {
            e.preventDefault();
            void choose(file);
          }
        }}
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
        disabled={!canSend}
        className="size-11 shrink-0 rounded-full"
      >
        <ArrowUp className="size-5" />
      </Button>
    </form>
  );
  const footer = (
    <div className="border-t bg-card">
      {photo && (
        <div className="flex items-center gap-3 px-3 pt-3 sm:px-4">
          <span className="relative">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={photo.url}
              alt="Foto da inviare"
              className="size-20 rounded-xl object-cover"
            />
            <button
              type="button"
              onClick={removePhoto}
              aria-label="Togli la foto"
              className="absolute -top-2 -right-2 flex size-7 items-center justify-center rounded-full border bg-card text-foreground shadow-sm"
            >
              <X className="size-4" aria-hidden />
            </button>
          </span>
          <span className="text-[13px] text-muted-foreground">
            Foto pronta: aggiungi una didascalia o premi invia.
          </span>
        </div>
      )}
      {photoError && (
        <p role="alert" className="px-4 pt-2 text-[12px] text-destructive">
          {photoError}
        </p>
      )}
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
  return (
    <section
      aria-label="Conversazione"
      className={cn(
        "relative flex min-h-0 flex-col overflow-hidden rounded-2xl border bg-card",
        className,
      )}
      onDragEnter={(event) => {
        if (!event.dataTransfer.types.includes("Files")) return;
        event.preventDefault();
        dragDepth.current += 1;
        setDragging(true);
      }}
      onDragOver={(event) => {
        if (!event.dataTransfer.types.includes("Files")) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = disabled || preparing ? "none" : "copy";
      }}
      onDragLeave={() => {
        if (dragDepth.current > 0 && --dragDepth.current === 0)
          setDragging(false);
      }}
      onDrop={(event) => {
        if (!event.dataTransfer.types.includes("Files")) return;
        event.preventDefault();
        dragDepth.current = 0;
        setDragging(false);
        if (disabled || preparation.current) return;
        const files = event.dataTransfer.files;
        if (files.length > 1) {
          setPhotoError("Trascina una sola foto alla volta.");
          return;
        }
        void choose(files[0]);
      }}
    >
      {children}
      {footer}
      {dragging && !disabled && !preparing && (
        <div
          aria-hidden
          className="pointer-events-none absolute inset-2 z-10 flex flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-primary/50 bg-background/95 p-4 text-center text-sm font-semibold text-foreground"
        >
          <ImagePlus className="size-8 text-primary" />
          Rilascia qui la foto
        </div>
      )}
    </section>
  );
}
