import type { CrmState, CrmStudent } from "./model.ts";
import { coachingRows, coachingTodo } from "./coaching-todo.ts";
import {
  includedPlans,
  plansDelivered,
  programCoachId,
  renewedUntil,
} from "./online-coaching.ts";
import { guidedCategories, guidedLabel, shiftDay } from "./plan-cycles.ts";
import { guidedRow } from "./guided-todo.ts";
import { lessonsToCount } from "./lesson-accrual.ts";
import { remainingCredit } from "./lesson-wallet.ts";
import { units } from "./money.ts";
import { coachingNotices } from "./coaching-notices.ts";
import { studentAccessEnabled } from "./student-access.ts";
import { ageOn, birthDatePropertyId } from "./student-age.ts";

export type ReminderKind =
  | "plan"
  | "guided"
  | "lesson"
  | "pack"
  | "message"
  | "race"
  | "birthday"
  | "subscription";

/** Something the team should remember, on a day, about a student. */
export interface Reminder {
  id: string;
  kind: ReminderKind;
  /** YYYY-MM-DD; a plan to prepare can be overdue (before today). */
  date: string;
  student: CrmStudent;
  title: string;
  detail: string;
  href: string;
}

const kindOrder: Record<ReminderKind, number> = {
  plan: 0,
  guided: 1,
  lesson: 2,
  pack: 3,
  message: 4,
  race: 5,
  subscription: 6,
  birthday: 7,
};

const romeDay = (iso: string) =>
  new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Rome" }).format(
    new Date(iso),
  );

/** Next birthday on or after `today` (29 February counts on 28 in other years). */
function nextBirthday(birthDate: string, today: string) {
  const [, month, day] = birthDate.split("-");
  const on = (year: number) => {
    const leap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
    return `${year}-${month}-${month === "02" && day === "29" && !leap ? "28" : day}`;
  };
  const year = Number(today.slice(0, 4));
  return on(year) >= today ? on(year) : on(year + 1);
}

/**
 * What is coming up in the next `days` days: plans to prepare (also overdue),
 * races, expiring Coaching online subscriptions and birthdays. Soonest first.
 */
export function upcomingReminders(
  state: CrmState,
  today: string,
  {
    days = 10,
    plans = true,
    coaching = true,
    lessons = true,
    payments = true,
  }: {
    days?: number;
    plans?: boolean;
    coaching?: boolean;
    lessons?: boolean;
    payments?: boolean;
  } = {},
): Reminder[] {
  const until = shiftDay(today, days);
  const students = state.students.filter((s) => !s.archived);
  const profile = (s: CrmStudent) =>
    `/admin/studenti/${encodeURIComponent(s.id)}`;
  const client = (s: CrmStudent) =>
    `/admin/coaching-online/${encodeURIComponent(s.id)}`;
  const reminders: Reminder[] = [];
  const rows = coachingRows(state, today);
  if (plans)
    for (const { student, subscription, due, assigned } of coachingTodo(
      state,
      rows,
      today,
    ))
      if (due.dueOn <= until) {
        const number = plansDelivered(assigned, subscription) + 1;
        const coachId = programCoachId(subscription, number);
        const coach = state.admins.find((a) => a.id === coachId);
        reminders.push({
          id: `plan:${student.id}`,
          kind: "plan",
          date: due.dueOn,
          student,
          title: "Nuovo programma da preparare",
          detail: `Programma ${number} di ${includedPlans(subscription)}${coach ? ` · ${coach.name}` : ""}`,
          href: client(student),
        });
      }
  // Guided programs: the next block to publish, or to assign once it is out.
  if (plans)
    for (const student of students)
      for (const enrollment of student.guidedPrograms ?? []) {
        const { id: category } =
          guidedCategories.find((c) => c.id === enrollment.category) ?? {};
        if (!category) continue;
        const row = guidedRow(state, student, category, today)!;
        const next = row.state;
        if (row.status === "unpaid") {
          reminders.push({
            id: `guided:${student.id}:${category}`,
            kind: "guided",
            date: today,
            student,
            title: "Rinnovo non pagato",
            detail: `${guidedLabel(category)} · Stripe sta riprovando`,
            href: `/admin/programmi-guidati/${encodeURIComponent(category)}/${encodeURIComponent(student.id)}`,
          });
          continue;
        }
        if (next.state !== "due" || next.dueOn > until) continue;
        // Paid by subscription: a published block opens by itself.
        if (row.automatic && next.plan) continue;
        reminders.push({
          id: `guided:${student.id}:${category}`,
          kind: "guided",
          date: next.dueOn,
          student,
          title: next.plan
            ? `Assegna il Blocco ${next.blockNumber}`
            : `Blocco ${next.blockNumber} da pubblicare`,
          detail: `${guidedLabel(category)}${next.plan ? "" : " · finché non è pubblicato resta in attesa"}`,
          href: `/admin/programmi-guidati/${encodeURIComponent(category)}${next.plan ? `/${encodeURIComponent(student.id)}` : ""}`,
        });
      }
  // Lessons of past days that the evening count could not close by itself.
  if (lessons)
    for (const lesson of lessonsToCount(state)) {
      const date = romeDay(lesson.startsAt);
      const booking = (state.bookings ?? []).find(
        (b) => b.lessonId === lesson.id && !b.cancelled,
      );
      const student = state.students.find((s) => s.id === booking?.studentId);
      if (!student || date >= today) continue;
      reminders.push({
        id: `lesson:${lesson.id}`,
        kind: "lesson",
        date,
        student,
        title: "Lezione da confermare",
        detail: `${lesson.title} · manca la sede o il prezzo`,
        href: `/admin/lezioni/${encodeURIComponent(lesson.id)}`,
      });
    }
  // Packs never expire: on their day the team is reminded of the hours left.
  // It stays until the date is moved or the hours are used.
  if (payments)
    for (const student of students)
      for (const credit of student.lessonWallet?.credits ?? []) {
        const left = remainingCredit(student.lessonWallet!, credit);
        if (!credit.expiresAt || credit.expiresAt > until || left <= 0)
          continue;
        reminders.push({
          id: `pack:${student.id}:${credit.id}`,
          kind: "pack",
          date: credit.expiresAt,
          student,
          title: "Pacchetto ancora aperto",
          detail: `${credit.name} · restano ${units(left, credit.unit)}`,
          href: `${profile(student)}?tab=lessons`,
        });
      }
  // Automatic chat messages that cannot leave: who has no account yet.
  if (coaching)
    for (const notice of coachingNotices(state, today)) {
      const coach = state.admins.find((a) => a.id === notice.coachId);
      const noStudent =
        !studentAccessEnabled(notice.student) ||
        notice.student.access?.status !== "active";
      const noCoach = coach?.access?.status !== "active";
      if (!noStudent && !noCoach) continue;
      reminders.push({
        id: `message:${notice.key}`,
        kind: "message",
        date: today,
        student: notice.student,
        title: "Messaggio automatico non inviato",
        detail: noStudent
          ? "Non ha ancora l’account: scrivigli tu"
          : `${coach?.name ?? "Il coach"} non ha ancora l’account: scrivigli tu`,
        href: `/admin/chat/${encodeURIComponent(notice.student.id)}`,
      });
    }
  for (const student of students)
    for (const race of student.races ?? [])
      if (race.date >= today && race.date <= until)
        reminders.push({
          id: `race:${student.id}:${race.id}`,
          kind: "race",
          date: race.date,
          student,
          title: "Gara",
          detail: [race.name, race.location].filter(Boolean).join(" · "),
          href: `${profile(student)}?tab=training`,
        });
  if (coaching)
    for (const { student, subscription, status } of rows)
      if (
        status !== "expired" &&
        status !== "upcoming" &&
        !renewedUntil(student.onlineSubscriptions, subscription) &&
        subscription.endsOn >= today &&
        subscription.endsOn <= until
      )
        reminders.push({
          id: `subscription:${student.id}:${subscription.id}`,
          kind: "subscription",
          date: subscription.endsOn,
          student,
          title: "Pacchetto in chiusura",
          detail: `Coaching online di ${subscription.durationMonths} mesi · chiedi se vuole rinnovare`,
          href: client(student),
        });
  for (const student of students) {
    const birthDate = student.properties?.[birthDatePropertyId];
    if (typeof birthDate !== "string" || ageOn(birthDate, today) === null)
      continue;
    const date = nextBirthday(birthDate, today);
    if (date > until) continue;
    const age = ageOn(birthDate, date);
    reminders.push({
      id: `birthday:${student.id}`,
      kind: "birthday",
      date,
      student,
      title: "Compleanno",
      detail: age === null ? "" : `Compie ${age} anni`,
      href: profile(student),
    });
  }
  return reminders.toSorted(
    (a, b) =>
      a.date.localeCompare(b.date) ||
      kindOrder[a.kind] - kindOrder[b.kind] ||
      `${a.student.lastName} ${a.student.firstName}`.localeCompare(
        `${b.student.lastName} ${b.student.firstName}`,
        "it",
      ),
  );
}
