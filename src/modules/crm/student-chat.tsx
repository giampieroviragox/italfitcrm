"use client";
import Link from "next/link";
import { MessageCircle } from "lucide-react";
import { cn } from "@/lib/utils";
import { useChatInbox } from "./chat-provider";
import { ChatConversation } from "./chat-conversation";
import { useChatThread } from "./use-chat-thread";
import { studentPaths } from "./student-shell";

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
  coachName,
}: {
  studentId: string;
  coachName?: string;
}) {
  const { enabled } = useChatInbox();
  if (!enabled)
    return (
      <p className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">
        La chat non è disponibile in questa anteprima.
      </p>
    );
  return <StudentThread studentId={studentId} coachName={coachName} />;
}
function StudentThread({
  studentId,
  coachName,
}: {
  studentId: string;
  coachName?: string;
}) {
  const thread = useChatThread(studentId);
  return (
    <ChatConversation
      thread={thread}
      viewer="student"
      emptyText={`Scrivi qui al tuo coach${coachName ? `, ${coachName}` : ""}: dubbi sul piano, sensazioni dopo l’allenamento, imprevisti. Ti risponde il team che ti segue.`}
      // Header, title and tab bar stay in view; the messages scroll inside.
      className="h-[calc(100dvh-15rem-env(safe-area-inset-bottom))] min-h-[22rem] sm:h-[calc(100dvh-15rem)]"
    />
  );
}
