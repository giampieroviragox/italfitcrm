"use client";

import {
  ArrowUpRight,
  CalendarDays,
  ChevronRight,
  Dumbbell,
  Laptop,
  MessageSquareText,
  Receipt as ReceiptIcon,
} from "lucide-react";
import type { ReactNode } from "react";
import { formatDate } from "@/lib/format";
import {
  daysUntil,
  feedbackFor,
  overallRatings,
  upcomingRaces,
} from "./cycle-feedback";
import { todayRome } from "./fitness-logic";
import { useClock } from "./use-clock";
import { bookedCharges, bookedFromPacks } from "./lesson-accrual";
import {
  emptyWallet,
  outstandingAmount,
  remainingCredit,
} from "./lesson-wallet";
import type { CrmState, CrmStudent } from "./model";
import { euro, units } from "./money";
import {
  assignmentsInPeriod,
  coachingOutstanding,
  currentSubscription,
  includedPlans,
  plansDelivered,
  subscriptionStatus,
} from "./online-coaching";
import { SubscriptionStatusBadge, coachLabel } from "./online-coaching-view";
import { useCan } from "./store";
import { studentAccess } from "./tier-access";
import { loggedSessions } from "./workout-log";
import { currentAssignment, periodLabel } from "./plan-cycles";

const dateTime = (iso: string) =>
  new Intl.DateTimeFormat("it-IT", {
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Europe/Rome",
  }).format(new Date(iso));
const romeDay = (iso: string) =>
  new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Rome" }).format(
    new Date(iso),
  );

function Card({
  title,
  icon,
  action,
  children,
}: {
  title: string;
  icon: ReactNode;
  action?: { label: string; onClick: () => void };
  children: ReactNode;
}) {
  return (
    <section className="flex min-w-0 flex-col rounded-2xl border bg-card">
      <div className="flex items-center justify-between gap-3 px-4 pt-4 sm:px-5">
        <h2 className="flex items-center gap-2 text-base font-semibold">
          <span className="text-muted-foreground" aria-hidden>
            {icon}
          </span>
          {title}
        </h2>
        {action && (
          <button
            type="button"
            onClick={action.onClick}
            className="inline-flex min-h-8 items-center gap-1 text-xs font-semibold text-muted-foreground transition-colors hover:text-foreground"
          >
            {action.label}
            <ArrowUpRight className="size-3.5" aria-hidden />
          </button>
        )}
      </div>
      <div className="flex-1 px-4 pt-3 pb-4 text-sm sm:px-5">{children}</div>
    </section>
  );
}
function Rows({ children }: { children: ReactNode }) {
  return <dl className="divide-y">{children}</dl>;
}
function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-2 last:pb-0">
      <dt className="shrink-0 text-muted-foreground">{label}</dt>
      <dd className="min-w-0 text-right font-medium break-words tabular-nums">
        {children}
      </dd>
    </div>
  );
}
const empty = (text: string) => <p className="text-muted-foreground">{text}</p>;

/** What matters about a student today, with links to each section. */
export function StudentOverview({
  student,
  state,
  open,
}: {
  student: CrmStudent;
  state: CrmState;
  open: (tab: string) => void;
}) {
  const can = useCan();
  const today = todayRome();
  const now = useClock();
  const services = studentAccess(state, student);
  const assignments = (state.assignments ?? []).filter(
    (a) => a.studentId === student.id,
  );
  const subscription = currentSubscription(student.onlineSubscriptions, today);
  const plan = currentAssignment(assignments, today);
  const entries = student.workoutEntries ?? [];
  const workouts = loggedSessions(assignments, entries);
  const planDone = plan
    ? new Set(
        entries
          .filter(
            (e) =>
              e.completed &&
              e.assignmentId === plan.id &&
              e.assignmentCreatedAt === plan.createdAt,
          )
          .map((e) => e.sessionId),
      ).size
    : 0;
  const nextLesson = (state.bookings ?? [])
    .filter((b) => b.studentId === student.id && !b.cancelled)
    .flatMap((b) => {
      const lesson = state.lessons?.find((l) => l.id === b.lessonId);
      return lesson && !lesson.cancelled && Date.parse(lesson.startsAt) > now
        ? [lesson]
        : [];
    })
    .toSorted((a, b) => a.startsAt.localeCompare(b.startsAt))[0];
  const wallet = student.lessonWallet ?? emptyWallet;
  const thisMonth = wallet.lessons.filter((l) =>
    romeDay(l.startsAt).startsWith(today.slice(0, 7)),
  );
  const left = (unit: "minutes" | "lessons") =>
    wallet.credits
      .filter((c) => c.unit === unit)
      .reduce((sum, c) => sum + remainingCredit(wallet, c), 0);
  const remaining =
    (["minutes", "lessons"] as const)
      .filter((unit) => left(unit) > 0)
      .map((unit) => units(left(unit), unit))
      .join(" e ") || (wallet.credits.length ? "Finito" : "—");
  const booked = bookedFromPacks(
    bookedCharges(state, student).charges.values(),
  );
  const bookedText = (["minutes", "lessons"] as const)
    .filter((unit) => booked[unit] > 0)
    .map((unit) => units(booked[unit], unit))
    .join(" e ");
  const races = upcomingRaces(student.races, today);
  const feedback = (student.cycleFeedback ?? []).toSorted((a, b) =>
    b.submittedAt.localeCompare(a.submittedAt),
  )[0];
  const notes = (student.notes ?? [])
    .toSorted((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 3);

  const seesPayments = can("payments");
  const reserved = can("students.private");
  const seesCoaching = can("coaching") || can("accounting.online");
  const toPay =
    (seesPayments ? outstandingAmount(wallet) : 0) +
    (seesCoaching ? coachingOutstanding(student) : 0);
  const waiting = [
    ...(seesPayments ? (wallet.receipts ?? []) : []),
    ...(seesCoaching ? (student.onlineReceipts ?? []) : []),
  ].filter((r) => r.status === "pending");
  // Only the services the student has, or had: no empty boxes for the rest.
  const training =
    services.plans || Boolean(subscription) || assignments.length > 0;
  const inVenue =
    reserved &&
    (services.lessons ||
      Boolean(nextLesson) ||
      wallet.lessons.length + wallet.credits.length > 0);
  const delivered =
    subscription &&
    plansDelivered(
      assignmentsInPeriod(state.assignments ?? [], student.id, subscription),
      subscription,
    );

  const figures = [
    ...(seesPayments || seesCoaching
      ? [
          {
            label: "Da saldare",
            value: euro(toPay),
            detail: toPay ? "Lezioni, pacchetti e coaching" : "Tutto in regola",
            accent: toPay > 0,
            tab: seesPayments ? "payments" : "coaching",
          },
        ]
      : []),
    ...(training
      ? [
          {
            label: "Programma",
            value: subscription
              ? `${delivered} di ${includedPlans(subscription)}`
              : "—",
            detail: subscription
              ? `Pacchetto fino al ${formatDate(subscription.endsOn)}`
              : "Nessun abbonamento",
            tab: "coaching",
          },
        ]
      : []),
    ...(inVenue
      ? [
          ...(seesPayments
            ? [
                {
                  label: "Ore nel pacchetto",
                  value: remaining,
                  detail: bookedText
                    ? `${bookedText} già prenotate`
                    : wallet.credits.length
                      ? "Nessuna prenotata"
                      : "Nessun pacchetto",
                  tab: "lessons",
                },
              ]
            : []),
          {
            label: "Prossima lezione",
            value: nextLesson ? dateTime(nextLesson.startsAt) : "—",
            detail: nextLesson
              ? `${nextLesson.location} · ${nextLesson.coach}`
              : "Nessuna prenotata",
            tab: "lessons",
          },
        ]
      : []),
  ];

  return (
    <div className="@container space-y-4">
      {waiting.length > 0 && (
        <button
          type="button"
          onClick={() => open(seesPayments ? "payments" : "coaching")}
          className="flex w-full items-center gap-3 rounded-2xl border border-amber-500/25 bg-amber-500/10 px-4 py-3 text-left text-sm text-amber-900 transition-colors hover:bg-amber-500/15 dark:text-amber-200"
        >
          <ReceiptIcon className="size-4 shrink-0" aria-hidden />
          <span className="min-w-0 flex-1 font-medium">
            {waiting.length === 1
              ? "Una ricevuta da approvare"
              : `${waiting.length} ricevute da approvare`}{" "}
            · {euro(waiting.reduce((sum, r) => sum + r.amount, 0))}
          </span>
          <ChevronRight className="size-4 shrink-0" aria-hidden />
        </button>
      )}
      {figures.length > 0 && (
        <div className="grid gap-px overflow-hidden rounded-2xl border bg-border grid-cols-2 @4xl:grid-cols-[repeat(auto-fit,minmax(0,1fr))]">
          {figures.map((f) => (
            <button
              key={f.label}
              type="button"
              onClick={() => open(f.tab)}
              className="min-w-0 bg-card px-4 py-3.5 text-left last:odd:col-span-2 @4xl:last:odd:col-span-1 transition-colors hover:bg-subtle focus-visible:outline-offset-[-3px] sm:px-5"
            >
              <span className="block text-[13px] text-muted-foreground">
                {f.label}
              </span>
              <span
                className={`mt-1 block text-base leading-6 font-semibold tracking-tight tabular-nums @4xl:text-lg ${"accent" in f && f.accent ? "text-[var(--workspace-accent)]" : ""}`}
              >
                {f.value}
              </span>
              <span className="mt-0.5 block truncate text-xs text-muted-foreground">
                {f.detail}
              </span>
            </button>
          ))}
        </div>
      )}
      <div className="grid gap-4 @3xl:grid-cols-2">
        {training && (
          <Card
            title="Coaching online"
            icon={<Laptop className="size-4" />}
            action={{ label: "Apri", onClick: () => open("coaching") }}
          >
            {subscription || plan ? (
              <Rows>
                {subscription && (
                  <>
                    <Row label="Abbonamento">
                      <span className="inline-flex items-center gap-2">
                        {subscription.durationMonths} mesi
                        <SubscriptionStatusBadge
                          status={subscriptionStatus(subscription, today)}
                        />
                      </span>
                    </Row>
                    <Row label="Periodo">
                      {formatDate(subscription.startsOn)} →{" "}
                      {formatDate(subscription.endsOn)}
                    </Row>
                    <Row label="Coach">
                      {coachLabel(state, subscription.coachId)}
                    </Row>
                  </>
                )}
                <Row label="Piano in corso">
                  {plan ? (
                    <button
                      type="button"
                      onClick={() => open("plans")}
                      className="text-right underline-offset-4 first-letter:uppercase hover:underline"
                    >
                      {plan.snapshot.title} · {periodLabel(plan)}
                    </button>
                  ) : (
                    "Nessuno"
                  )}
                </Row>
              </Rows>
            ) : (
              empty("Nessun abbonamento e nessun piano in corso.")
            )}
          </Card>
        )}
        {training && reserved && (
          <Card
            title="Allenamenti"
            icon={<Dumbbell className="size-4" />}
            action={{ label: "Progressi", onClick: () => open("training") }}
          >
            <Rows>
              <Row label="Sessioni del piano">
                {plan
                  ? `${planDone} di ${plan.snapshot.sessions.length} completate`
                  : "—"}
              </Row>
              <Row label="Ultimo allenamento">
                {workouts[0] ? formatDate(workouts[0].date) : "—"}
              </Row>
              <Row label="Prossima gara">
                {races[0] ? (
                  <>
                    {races[0].name}
                    <span className="block text-xs font-normal text-muted-foreground">
                      {formatDate(races[0].date)} · tra{" "}
                      {daysUntil(today, races[0].date)} giorni
                    </span>
                  </>
                ) : (
                  "—"
                )}
              </Row>
              <Row label="Ultimo feedback">
                {feedback
                  ? overallRatings[
                      feedback.rating as keyof typeof overallRatings
                    ]
                  : plan && !feedbackFor(student, plan)
                    ? "Non ancora compilato"
                    : "—"}
              </Row>
            </Rows>
          </Card>
        )}
        {inVenue && (
          <Card
            title="Lezioni in sede"
            icon={<CalendarDays className="size-4" />}
            action={{ label: "Apri", onClick: () => open("lessons") }}
          >
            <Rows>
              <Row label="Prossima">
                {nextLesson ? (
                  <>
                    {nextLesson.title}
                    <span className="block text-xs font-normal text-muted-foreground">
                      {dateTime(nextLesson.startsAt)}
                    </span>
                  </>
                ) : (
                  "Nessuna prenotata"
                )}
              </Row>
              {seesPayments && (
                <Row label="Svolte">
                  {wallet.lessons.length}
                  {wallet.lessons.length
                    ? ` · ${thisMonth.length} questo mese`
                    : ""}
                </Row>
              )}
            </Rows>
          </Card>
        )}
        {reserved && (
          <Card
            title="Note del team"
            icon={<MessageSquareText className="size-4" />}
            action={{
              label: notes.length ? "Tutte" : "Scrivi",
              onClick: () => open("notes"),
            }}
          >
            {notes.length ? (
              <ul className="divide-y">
                {notes.map((n) => (
                  <li key={n.id} className="py-2 last:pb-0">
                    <p className="line-clamp-3 break-words whitespace-pre-wrap">
                      {n.text}
                    </p>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {n.actorName || "Team"} ·{" "}
                      {formatDate(romeDay(n.createdAt))}
                    </p>
                  </li>
                ))}
              </ul>
            ) : (
              empty("Nessuna nota. Le vede solo il team.")
            )}
          </Card>
        )}
      </div>
    </div>
  );
}
