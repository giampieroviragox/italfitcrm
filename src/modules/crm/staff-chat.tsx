"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import { MessageCircle, Search } from "lucide-react";
import { cn } from "@/lib/utils";
import { normalize } from "./model";
import { useCrm, useRemoteMode } from "./store";
import { useChatInbox } from "./chat-provider";
import { ChatAvatar } from "./chat-conversation";
import { ChatPanel } from "./chat-panel";
import { useChatThread } from "./use-chat-thread";
import { unreadLabel } from "./student-chat";
import { chatPreview, type ChatAuthor, type ChatInboxEntry } from "./chat";
import { photoSrc } from "./student-photo";
import type { CrmStudent } from "./model";

export const chatPath = (studentId: string) =>
  `/admin/chat/${encodeURIComponent(studentId)}`;

const zone = "Europe/Rome";
function when(iso: string | null) {
  if (!iso) return "";
  const date = new Date(iso);
  const day = (d: Date) =>
    new Intl.DateTimeFormat("en-CA", { timeZone: zone }).format(d);
  return day(date) === day(new Date())
    ? new Intl.DateTimeFormat("it-IT", {
        timeZone: zone,
        hour: "2-digit",
        minute: "2-digit",
      }).format(date)
    : new Intl.DateTimeFormat("it-IT", {
        timeZone: zone,
        day: "numeric",
        month: "short",
      }).format(date);
}
const fullName = (s?: { firstName: string; lastName: string }) =>
  s ? `${s.firstName} ${s.lastName}`.trim() : "Studente";
/** Name and profile photo of a student, as the chat shows them. */
function studentPerson(s?: CrmStudent): ChatAuthor {
  const avatarUrl = s ? photoSrc(s) : undefined;
  return { name: fullName(s), ...(avatarUrl ? { avatarUrl } : {}) };
}

/**
 * Conversations of the students the member sees in the CRM. The list comes
 * from the server (already limited to them); the names from the CRM state,
 * which is filtered for the member too. Same conversation panel as the
 * student's: full screen on phones, list and chat side by side on desktop.
 */
export function StaffChatWorkspace({ studentId }: { studentId?: string }) {
  const remote = useRemoteMode();
  const { enabled } = useChatInbox();
  if (!remote || !enabled)
    return (
      <p className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">
        La chat è disponibile solo con il CRM collegato al database.
      </p>
    );
  return (
    // Under the 64px header, within the page's top and bottom padding.
    <div className="grid h-[calc(100dvh-9rem)] min-h-[28rem] gap-4 lg:grid-cols-[minmax(17rem,24rem)_minmax(0,1fr)]">
      <ConversationList
        selected={studentId}
        className={cn(studentId && "hidden lg:flex")}
      />
      {studentId ? (
        <StaffThread key={studentId} studentId={studentId} />
      ) : (
        <div className="hidden flex-col items-center justify-center gap-3 rounded-2xl border border-dashed text-sm text-muted-foreground lg:flex">
          <MessageCircle className="size-8 opacity-50" aria-hidden />
          Scegli una conversazione o cerca uno studente.
        </div>
      )}
    </div>
  );
}

function ConversationList({
  selected,
  className,
}: {
  selected?: string;
  className?: string;
}) {
  const state = useCrm();
  const { conversations, loaded } = useChatInbox();
  const [query, setQuery] = useState("");
  const students = useMemo(
    () => new Map(state.students.map((s) => [s.id, s])),
    [state.students],
  );
  const q = normalize(query.trim());
  const matches = (id: string) => {
    const s = students.get(id);
    return Boolean(
      s && (!q || normalize(`${s.firstName} ${s.lastName}`).includes(q)),
    );
  };
  const started = conversations.filter((c) => matches(c.studentId));
  const others = q
    ? state.students
        .filter(
          (s) =>
            !s.archived &&
            !conversations.some((c) => c.studentId === s.id) &&
            matches(s.id),
        )
        .slice(0, 20)
    : [];
  return (
    <section
      aria-label="Conversazioni"
      className={cn(
        "flex min-h-0 flex-col overflow-hidden rounded-2xl border bg-card",
        className,
      )}
    >
      <div className="border-b p-3">
        <label className="relative block">
          <span className="sr-only">Cerca uno studente</span>
          <Search
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden
          />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Cerca uno studente"
            className="h-10 w-full rounded-full border border-input bg-background pr-3 pl-9 text-sm outline-none placeholder:text-muted-foreground focus-visible:border-[var(--border-focus)]"
          />
        </label>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto p-1.5">
        {!loaded ? (
          <p className="p-4 text-sm text-muted-foreground">Caricamento…</p>
        ) : !started.length && !others.length ? (
          <p className="p-4 text-sm text-balance text-muted-foreground">
            {q
              ? "Nessuno studente trovato tra quelli che segui."
              : "Nessuna conversazione. Cerca uno studente per scrivergli."}
          </p>
        ) : (
          <ul className="space-y-0.5">
            {started.map((c) => (
              <ConversationItem
                key={c.studentId}
                entry={c}
                person={studentPerson(students.get(c.studentId))}
                active={c.studentId === selected}
              />
            ))}
            {others.length > 0 && (
              <li className="px-3 pt-3 pb-1 text-[12px] font-semibold text-muted-foreground">
                Nuova conversazione
              </li>
            )}
            {others.map((s) => (
              <li key={s.id}>
                <Link
                  href={chatPath(s.id)}
                  aria-current={s.id === selected ? "page" : undefined}
                  className={cn(
                    "flex items-center gap-3 rounded-xl px-2.5 py-2 hover:bg-muted",
                    s.id === selected && "bg-muted",
                  )}
                >
                  <ChatAvatar
                    author={studentPerson(s)}
                    className={cn(
                      "size-11 text-[13px]",
                      s.id === selected && "bg-background",
                    )}
                  />
                  {/* The email tells apart students with the same name. */}
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-semibold">
                      {fullName(s)}
                    </span>
                    <span className="block truncate text-[12px] text-muted-foreground">
                      {s.email}
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

function ConversationItem({
  entry,
  person,
  active,
}: {
  entry: ChatInboxEntry;
  person: ChatAuthor;
  active: boolean;
}) {
  const last = entry.last;
  const preview = last
    ? `${last.mine ? "Tu: " : last.authorKind === "staff" ? "Team: " : ""}${chatPreview(last)}`
    : "";
  return (
    <li>
      <Link
        href={chatPath(entry.studentId)}
        aria-current={active ? "page" : undefined}
        className={cn(
          "flex items-center gap-3 rounded-xl px-2.5 py-2 hover:bg-muted",
          active && "bg-muted",
        )}
      >
        <ChatAvatar
          author={person}
          className={cn("size-11 text-[13px]", active && "bg-background")}
        />
        <span className="min-w-0 flex-1">
          <span className="flex items-baseline justify-between gap-2">
            <span
              className={cn(
                "truncate text-[15px]",
                entry.unread ? "font-bold" : "font-semibold",
              )}
            >
              {person.name}
            </span>
            <span
              className={cn(
                "shrink-0 text-[11px] tabular-nums",
                entry.unread
                  ? "font-semibold text-[var(--workspace-accent)]"
                  : "text-muted-foreground",
              )}
            >
              {when(entry.lastMessageAt)}
            </span>
          </span>
          <span className="mt-0.5 flex items-center justify-between gap-2">
            <span
              className={cn(
                "truncate text-[13px]",
                entry.unread ? "text-foreground" : "text-muted-foreground",
              )}
            >
              {preview}
            </span>
            {entry.unread > 0 && (
              <span className="flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-primary px-1 text-[11px] font-bold text-primary-foreground tabular-nums">
                <span className="sr-only">Non letti: </span>
                {unreadLabel(entry.unread)}
              </span>
            )}
          </span>
        </span>
      </Link>
    </li>
  );
}

function StaffThread({ studentId }: { studentId: string }) {
  const state = useCrm();
  const student = state.students.find((s) => s.id === studentId);
  const thread = useChatThread(studentId);
  const person = studentPerson(student);
  return (
    <ChatPanel
      thread={thread}
      viewer="staff"
      person={person}
      subtitle="Studente · Apri la scheda"
      personHref={
        student
          ? `/admin/studenti/${encodeURIComponent(student.id)}`
          : undefined
      }
      backHref="/admin/chat"
      // The list sits beside the conversation from `lg` up.
      backClassName="lg:hidden"
      counterpart={student?.firstName}
      emptyText={`Nessun messaggio. Scrivi a ${student?.firstName ?? "questo studente"}: vedrà il messaggio nella sua area.`}
    />
  );
}
