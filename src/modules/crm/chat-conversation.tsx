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
  chatMessagePhotos,
  chatPhotoCountError,
  chatPhotoMaxCount,
  type ChatAuthor,
  type ChatAuthorKind,
  type ChatMessage,
  type ChatPhotoSize,
} from "./chat";
import type { ChatThread } from "./use-chat-thread";
import { prepareChatPhoto, type ChatPhotoDraft } from "./chat-photo";
import { looksHeicByName, photoAccept } from "@/lib/image-format";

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

type DisplayPhoto = ChatPhotoSize & { src: string };

function BubblePhotos({
  photos,
  onOpen,
}: {
  photos: DisplayPhoto[];
  onOpen?: (src: string) => void;
}) {
  const first = photos[0];
  if (!first) return null;
  if (photos.length === 1)
    return (
      <BubblePhoto
        {...first}
        onOpen={onOpen ? () => onOpen(first.src) : undefined}
      />
    );

  return (
    <div className="grid grid-cols-2 gap-1">
      {photos.map(({ src, width, height }, index) => {
        const image = (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={src}
            width={width}
            height={height}
            alt={onOpen ? "" : `Foto ${index + 1}`}
            loading="lazy"
            draggable={false}
            className="block aspect-square h-auto w-full rounded-lg object-cover"
          />
        );
        return onOpen ? (
          <button
            key={src}
            type="button"
            aria-label={`Apri la foto ${index + 1} di ${photos.length}`}
            onClick={() => onOpen(src)}
            className="overflow-hidden rounded-lg focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] focus-visible:outline-none"
          >
            {image}
          </button>
        ) : (
          <Fragment key={src}>{image}</Fragment>
        );
      })}
    </div>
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
      onSend={(text, photos) => {
        stick.current = true;
        void thread.send(text, photos);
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
                photos={chatMessagePhotos(m).map((photo, index) => ({
                  ...photo,
                  src: thread.photoUrl(m.id, index),
                }))}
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
                    o.photos.length ? photoBubble : "px-3.5 py-2",
                    o.status === "failed"
                      ? "border border-destructive/40 bg-destructive/10"
                      : "bg-primary/70 text-primary-foreground",
                  )}
                >
                  <BubblePhotos
                    photos={o.photos.map((photo) => ({
                      ...photo,
                      src: photo.url,
                    }))}
                  />
                  {o.body && (
                    <div
                      className={cn(o.photos.length > 0 && "px-2.5 pt-1 pb-1")}
                    >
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
  photos,
  onOpenPhoto,
  receipt,
}: {
  message: ChatMessage;
  previous?: ChatMessage;
  author?: ChatAuthor;
  photos: DisplayPhoto[];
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
  const hasPhotos = photos.length > 0;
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
              hasPhotos ? photoBubble : "px-3.5 py-2",
              m.mine
                ? "rounded-br-md bg-primary text-primary-foreground"
                : "rounded-bl-md bg-muted text-foreground",
            )}
          >
            <BubblePhotos photos={photos} onOpen={onOpenPhoto} />
            <div
              className={cn(
                hasPhotos && "px-2.5 pt-1 pb-0.5",
                hasPhotos && !m.body && "text-right",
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
  onSend: (text: string, photos: ChatPhotoDraft[]) => void;
}) {
  const [text, setText] = useState("");
  const [photos, setPhotos] = useState<ChatPhotoDraft[]>([]);
  const [preparing, setPreparing] = useState(false);
  const [photoError, setPhotoError] = useState("");
  const [dragging, setDragging] = useState(false);
  const dragDepth = useRef(0);
  const draftRef = useRef<ChatPhotoDraft[]>([]);
  const preparation = useRef(false);
  const area = useRef<HTMLTextAreaElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const trimmed = text.trim();
  const tooLong = trimmed.length > chatMaxLength;
  const hasPhotos = photos.length > 0;
  const manyPhotos = photos.length > 1;
  const canSend =
    (Boolean(trimmed) || hasPhotos) && !tooLong && !disabled && !preparing;
  useEffect(
    () => () => {
      preparation.current = false;
      for (const photo of draftRef.current) URL.revokeObjectURL(photo.url);
      draftRef.current = [];
    },
    [],
  );
  useLayoutEffect(() => {
    const el = area.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  }, [text, photos]);
  const choose = async (files: File[]) => {
    if (!files.length || disabled || preparation.current) return;
    const available = chatPhotoMaxCount - draftRef.current.length;
    if (available === 0) {
      setPhotoError(chatPhotoCountError);
      return;
    }
    preparation.current = true;
    setPhotoError("");
    setPreparing(true);
    let error = "";
    // Decode one at a time to keep memory bounded for camera photos.
    for (const file of files) {
      if (draftRef.current.length === chatPhotoMaxCount) {
        error = [error, chatPhotoCountError].filter(Boolean).join(" ");
        break;
      }
      try {
        const draft = await prepareChatPhoto(file);
        if (!preparation.current) {
          URL.revokeObjectURL(draft.url);
          return;
        }
        draftRef.current = [...draftRef.current, draft];
        setPhotos(draftRef.current);
      } catch (e) {
        if (!preparation.current) return;
        error ||= (e as Error).message;
      }
    }
    preparation.current = false;
    setPreparing(false);
    setPhotoError(error);
    area.current?.focus();
  };
  const removePhoto = (url: string) => {
    URL.revokeObjectURL(url);
    draftRef.current = draftRef.current.filter((photo) => photo.url !== url);
    setPhotoError("");
    setPhotos(draftRef.current);
    area.current?.focus();
  };
  const submit = () => {
    if (!canSend || preparation.current) return;
    // The thread owns the preview from here and releases it when sent.
    onSend(trimmed, draftRef.current);
    draftRef.current = [];
    setText("");
    setPhotos([]);
    setPhotoError("");
    area.current?.focus();
  };
  const attachButton = (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      aria-label={hasPhotos ? "Allega altre foto" : "Allega foto"}
      title={hasPhotos ? "Allega altre foto" : "Allega foto"}
      disabled={disabled || preparing || photos.length === chatPhotoMaxCount}
      onClick={() => picker.current?.click()}
      className={cn(
        "size-11 shrink-0 text-muted-foreground hover:text-foreground",
        hasPhotos
          ? "rounded-[10px] border border-dashed border-input"
          : "rounded-full",
      )}
    >
      {preparing ? (
        <Loader2 className="size-5 animate-spin" aria-hidden />
      ) : (
        <ImagePlus className="size-5" aria-hidden />
      )}
    </Button>
  );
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
        multiple
        className="sr-only"
        tabIndex={-1}
        aria-hidden
        onChange={(e) => {
          void choose(Array.from(e.target.files ?? []));
          // The same file can be chosen again after removing it.
          e.target.value = "";
        }}
      />
      {!hasPhotos && attachButton}
      <div
        className={cn(
          "flex min-w-0 flex-1",
          hasPhotos &&
            "gap-1.5 rounded-2xl border border-input bg-background p-1.5 focus-within:border-[var(--border-focus)]",
          hasPhotos && (manyPhotos ? "flex-col" : "items-center"),
        )}
      >
        {hasPhotos && (
          <div
            role="group"
            aria-label="Foto allegate"
            className="flex min-w-0 items-center gap-1.5"
          >
            <div className="flex min-w-0 gap-1.5 overflow-x-auto overscroll-x-contain">
              {photos.map((photo, index) => (
                <div
                  key={photo.url}
                  className="relative size-12 shrink-0 overflow-hidden rounded-[10px]"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={photo.url}
                    alt={`Foto ${index + 1} da inviare`}
                    draggable={false}
                    className="block size-full object-cover"
                  />
                  <button
                    type="button"
                    aria-label={`Rimuovi la foto ${index + 1}`}
                    onClick={() => removePhoto(photo.url)}
                    className="absolute top-0 right-0 flex size-11 justify-end p-0.5 outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-white"
                  >
                    <span className="grid size-5 place-items-center rounded-full bg-black/75 text-white">
                      <X className="size-3.5" aria-hidden />
                    </span>
                  </button>
                </div>
              ))}
            </div>
            {attachButton}
          </div>
        )}
        <label className="sr-only" htmlFor="chat-message">
          {hasPhotos ? "Didascalia facoltativa" : "Messaggio"}
        </label>
        <textarea
          ref={area}
          id="chat-message"
          rows={1}
          value={text}
          maxLength={chatMaxLength + 200}
          placeholder={hasPhotos ? "Didascalia…" : "Scrivi un messaggio"}
          onChange={(e) => setText(e.target.value)}
          onPaste={(e) => {
            const files = [...e.clipboardData.files].filter(
              (f) => f.type.startsWith("image/") || looksHeicByName(f),
            );
            if (files.length) {
              e.preventDefault();
              void choose(files);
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
          className={cn(
            "max-h-40 min-w-0 flex-1 resize-none text-base leading-snug outline-none placeholder:text-muted-foreground sm:text-[15px]",
            hasPhotos
              ? "min-h-12 bg-transparent px-2 py-3.5"
              : "min-h-11 rounded-xl border border-input bg-background px-3.5 py-2.5 focus-visible:border-[var(--border-focus)]",
          )}
        />
      </div>
      <Button
        type="submit"
        size="icon"
        aria-label="Invia"
        disabled={!canSend}
        className={cn("size-11 shrink-0 rounded-full", hasPhotos && "mb-2")}
      >
        <ArrowUp className="size-5" />
      </Button>
    </form>
  );
  const footer = (
    <div className="shrink-0 border-t bg-card">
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
        void choose(Array.from(event.dataTransfer.files));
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
          Rilascia qui le foto
        </div>
      )}
    </section>
  );
}
