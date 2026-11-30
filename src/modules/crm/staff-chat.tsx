"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import { ArrowLeft, MessageCircle, Search } from "lucide-react";
import { cn } from "@/lib/utils";
import { normalize } from "./model";
import { useCrm, useRemoteMode } from "./store";
import { useChatInbox } from "./chat-provider";
import { ChatConversation } from "./chat-conversation";
import { useChatThread } from "./use-chat-thread";
import { unreadLabel } from "./student-chat";
import { StudentIdentity } from "@/modules/students/components/student-identity";
import type { ChatInboxEntry } from "./chat";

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

/**
 * Conversations of the students the member sees in the CRM. The list comes
 * from the server (already limited to them); the names from the CRM state,
 * which is filtered for the member too.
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
    <div className="grid h-[calc(100dvh-8.5rem)] min-h-[28rem] gap-4 lg:grid-cols-[minmax(16rem,22rem)_minmax(0,1fr)]">
      <ConversationList
        selected={studentId}
        className={cn(studentId && "hidden lg:flex")}
      />
      {studentId ? (
        <StaffThread key={studentId} studentId={studentId} />
      ) : (
        <div className="hidden items-center justify-center rounded-2xl border border-dashed text-sm text-muted-foreground lg:flex">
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
            className="h-10 w-full rounded-xl border border-input bg-background pr-3 pl-9 text-sm outline-none placeholder:text-muted-foreground focus-visible:border-[var(--border-focus)]"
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
                name={fullName(students.get(c.studentId))}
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
                    "flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm hover:bg-muted",
                    s.id === selected && "bg-muted",
                  )}
                >
                  <StudentIdentity student={s} />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
const fullName = (s?: { firstName: string; lastName: string }) =>
  s ? `${s.firstName} ${s.lastName}` : "Studente";

function ConversationItem({
  entry,
  name,
  active,
}: {
  entry: ChatInboxEntry;
  name: string;
  active: boolean;
}) {
  const last = entry.last;
  const preview = last
    ? `${last.mine ? "Tu: " : last.authorKind === "staff" ? "Team: " : ""}${last.body.replace(/\s+/g, " ")}`
    : "";
  return (
    <li>
      <Link
        href={chatPath(entry.studentId)}
        aria-current={active ? "page" : undefined}
        className={cn(
          "flex items-start gap-3 rounded-xl px-3 py-2.5 hover:bg-muted",
          active && "bg-muted",
        )}
      >
        <span className="min-w-0 flex-1">
          <span className="flex items-baseline justify-between gap-2">
            <span
              className={cn(
                "truncate text-sm",
                entry.unread ? "font-bold" : "font-semibold",
              )}
            >
              {name}
            </span>
            <span className="shrink-0 text-[11px] text-muted-foreground tabular-nums">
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
  return (
    <div className="flex min-h-0 flex-col gap-3">
      <div className="flex items-center gap-3">
        <Link
          href="/admin/chat"
          aria-label="Tutte le conversazioni"
          className="flex size-9 items-center justify-center rounded-full border bg-card lg:hidden"
        >
          <ArrowLeft className="size-4" />
        </Link>
        {student ? (
          <Link
            href={`/admin/studenti/${encodeURIComponent(student.id)}`}
            className="min-w-0 rounded-xl hover:opacity-80"
          >
            <StudentIdentity student={student} />
          </Link>
        ) : (
          <span className="flex items-center gap-2 text-sm font-semibold">
            <MessageCircle className="size-4" /> Conversazione
          </span>
        )}
      </div>
      <ChatConversation
        thread={thread}
        viewer="staff"
        counterpart={student?.firstName}
        emptyText={`Nessun messaggio. Scrivi a ${student?.firstName ?? "questo studente"}: vedrà il messaggio nella sua area.`}
        className="flex-1"
      />
    </div>
  );
}
