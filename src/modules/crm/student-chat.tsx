"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { ChevronLeft, MessageCircle } from "lucide-react";
import { cn } from "@/lib/utils";
import { useChatInbox } from "./chat-provider";
import { ChatAvatar, ChatConversation } from "./chat-conversation";
import { useChatThread } from "./use-chat-thread";
import { studentPaths } from "./student-shell";
import type { StudentCoach } from "./student-coach";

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

export function unreadLabel(count: number) {
  return count > 99 ? "99+" : String(count);
}

/** Header button to the chat, with the unread count. */
export function StudentChatButton({ active }: { active: boolean }) {
  const { enabled, unread } = useChatInbox();
  if (!enabled) return null;
  return (
    <Link
      href={studentPaths.chat}
      aria-current={active ? "page" : undefined}
      aria-label={
        unread
          ? `Chat con il coach, ${unread} ${unread === 1 ? "messaggio non letto" : "messaggi non letti"}`
          : "Chat con il coach"
      }
      className={cn(
        "relative flex size-11 items-center justify-center rounded-full border border-input bg-card transition-colors hover:bg-muted",
        active && "bg-muted",
      )}
    >
      <MessageCircle
        className="size-[19px] text-[var(--workspace-accent)]"
        strokeWidth={1.9}
        aria-hidden
      />
      {unread > 0 && (
        <span
          aria-hidden
          className="absolute -top-1 -right-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-[var(--workspace-accent)] px-1 text-[11px] font-bold text-black tabular-nums"
        >
          {unreadLabel(unread)}
        </span>
      )}
    </Link>
  );
}

/** The student's conversation with the team that follows them. */
export function StudentChat({
  studentId,
  coach,
}: {
  studentId: string;
  coach?: StudentCoach;
}) {
  const { enabled } = useChatInbox();
  if (!enabled)
    return (
      <p className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">
        La chat non è disponibile in questa anteprima.
      </p>
    );
  return <StudentThread studentId={studentId} coach={coach} />;
}
function StudentThread({
  studentId,
  coach,
}: {
  studentId: string;
  coach?: StudentCoach;
}) {
  const thread = useChatThread(studentId);
  const viewport = usePhoneViewport();
  usePhoneScrollLock();
  const name = coach?.name ?? "Il tuo coach";
  return (
    // Phones: a full-screen layer over the app, sized to the visible area.
    // Wider screens: a card inside the student area.
    <div
      className="fixed inset-x-0 top-0 z-30 flex h-dvh flex-col bg-background sm:static sm:z-auto sm:h-[calc(100dvh-15rem)] sm:min-h-[22rem]"
      style={
        viewport
          ? {
              height: viewport.height,
              transform: `translateY(${viewport.top}px)`,
            }
          : undefined
      }
    >
      <header className="flex shrink-0 items-center gap-2 border-b bg-card/95 px-2 pt-[calc(0.5rem+env(safe-area-inset-top))] pb-2 backdrop-blur-md sm:hidden">
        <Link
          href={studentPaths.home}
          aria-label="Indietro"
          className="flex size-11 shrink-0 items-center justify-center rounded-full text-foreground transition-colors active:bg-muted"
        >
          <ChevronLeft className="size-7" strokeWidth={2} aria-hidden />
        </Link>
        <ChatAvatar author={coach} className="size-10 text-[13px]" />
        <div className="min-w-0 flex-1 pl-1">
          <p className="truncate text-[17px] leading-tight font-semibold">
            {name}
          </p>
          <p className="truncate text-[12px] text-muted-foreground">
            Il tuo coach · Team Italfit
          </p>
        </div>
      </header>
      <ChatConversation
        thread={thread}
        viewer="student"
        emptyText={`Scrivi qui al tuo coach${coach ? `, ${coach.name}` : ""}: dubbi sul piano, sensazioni dopo l’allenamento, imprevisti. Ti risponde il team che ti segue.`}
        className="flex-1 rounded-none border-0 bg-background sm:rounded-2xl sm:border sm:bg-card"
      />
    </div>
  );
}
