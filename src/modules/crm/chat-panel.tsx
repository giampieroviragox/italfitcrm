"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { ChevronLeft } from "lucide-react";
import { cn } from "@/lib/utils";
import type { ChatAuthor, ChatAuthorKind } from "./chat";
import { ChatAvatar, ChatConversation } from "./chat-conversation";
import type { ChatThread } from "./use-chat-thread";

const phone = "(max-width: 639px)";

/**
 * On phones the visible area shrinks when the keyboard opens, but `dvh`
 * does not: follow the visual viewport so the composer stays right above
 * the keyboard, like in a messaging app. Null on wider screens.
 */
function usePhoneViewport() {
  const [box, setBox] = useState<{ height: number; top: number } | null>(null);
  useEffect(() => {
    const vv = window.visualViewport;
    const media = window.matchMedia(phone);
    const update = () =>
      setBox(
        media.matches && vv ? { height: vv.height, top: vv.offsetTop } : null,
      );
    update();
    vv?.addEventListener("resize", update);
    vv?.addEventListener("scroll", update);
    media.addEventListener("change", update);
    return () => {
      vv?.removeEventListener("resize", update);
      vv?.removeEventListener("scroll", update);
      media.removeEventListener("change", update);
    };
  }, []);
  return box;
}

/** The page behind the full-screen chat must not scroll on phones. */
function usePhoneScrollLock() {
  useEffect(() => {
    if (!window.matchMedia(phone).matches) return;
    const root = document.documentElement;
    const previous = root.style.overflow;
    root.style.overflow = "hidden";
    return () => {
      root.style.overflow = previous;
    };
  }, []);
}

/**
 * A conversation as a messaging app shows it, the same for students and
 * coaches: header with back button, photo and name of the other side, the
 * messages, the composer. Full screen on phones; a full-height card on
 * wider screens (the parent decides its height there).
 */
export function ChatPanel({
  thread,
  viewer,
  person,
  subtitle,
  personHref,
  backHref,
  backClassName = "sm:hidden",
  counterpart,
  emptyText,
  className,
}: {
  thread: ChatThread;
  viewer: ChatAuthorKind;
  /** Who the conversation is with: name and photo in the header. */
  person: ChatAuthor;
  subtitle: string;
  /** Opens the other side's profile from the header. */
  personHref?: string;
  backHref: string;
  /** Where the back button is shown; on phones always. */
  backClassName?: string;
  counterpart?: string;
  emptyText: string;
  className?: string;
}) {
  const viewport = usePhoneViewport();
  usePhoneScrollLock();
  const identity = (
    <>
      <ChatAvatar author={person} className="size-10 text-[13px]" />
      <span className="min-w-0 flex-1 pl-1">
        <span className="block truncate text-[17px] leading-tight font-semibold">
          {person.name}
        </span>
        <span className="block truncate text-[12px] text-muted-foreground">
          {subtitle}
        </span>
      </span>
    </>
  );
  return (
    <div
      className={cn(
        "fixed inset-x-0 top-0 z-40 flex h-dvh flex-col bg-background",
        "sm:static sm:z-auto sm:h-full sm:min-h-0 sm:overflow-hidden sm:rounded-2xl sm:border",
        className,
      )}
      style={
        viewport
          ? {
              height: viewport.height,
              transform: `translateY(${viewport.top}px)`,
            }
          : undefined
      }
    >
      <header className="flex shrink-0 items-center gap-2 border-b bg-card/95 px-2 pt-[calc(0.5rem+env(safe-area-inset-top))] pb-2 backdrop-blur-md sm:px-4 sm:py-3">
        <Link
          href={backHref}
          aria-label="Indietro"
          className={cn(
            "-ml-1 flex size-11 shrink-0 items-center justify-center rounded-full text-foreground transition-colors hover:bg-muted active:bg-muted",
            backClassName,
          )}
        >
          <ChevronLeft className="size-7" strokeWidth={2} aria-hidden />
        </Link>
        {personHref ? (
          <Link
            href={personHref}
            className="flex min-w-0 flex-1 items-center gap-2 rounded-xl py-0.5 pr-2 transition-opacity hover:opacity-80"
          >
            {identity}
          </Link>
        ) : (
          <div className="flex min-w-0 flex-1 items-center gap-2">
            {identity}
          </div>
        )}
      </header>
      <ChatConversation
        thread={thread}
        viewer={viewer}
        counterpart={counterpart}
        emptyText={emptyText}
        className="flex-1 rounded-none border-0 bg-background"
      />
    </div>
  );
}
