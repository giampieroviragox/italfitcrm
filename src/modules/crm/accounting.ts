import { archivedOf } from "./archived-records.ts";
import type { PlanAssignment } from "./fitness-model.ts";
import {
  emptyWallet,
  isIndividualLesson,
  lessonVenues,
  outstandingAmount,
  type LessonVenue,
} from "./lesson-wallet.ts";
import { stripeName, subscriptionPayments } from "./guided-subscriptions.ts";
import type { CrmState, CrmStudent } from "./model.ts";
import {
  assignmentCoachId,
  assignmentsInPeriod,
  includedPlans,
  type ProgramFees,
  subscriptionForAssignment,
  subscriptionForMonth,
  subscriptionOpen,
} from "./online-coaching.ts";
import { activePlans, byStart } from "./plan-cycles.ts";
import {
  guidedPayments,
  merchandisePayments,
  shopName,
} from "./shop-orders.ts";

/** Monthly figures for online coaching, lessons and coach compensation (cents). */
const romeMonth = (iso: string) =>
  new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Europe/Rome",
    year: "numeric",
    month: "2-digit",
  }).format(new Date(iso));
const name = (s: CrmStudent) => `${s.firstName} ${s.lastName}`.trim();

const monthNumber = (month: string) =>
  Number(month.slice(0, 4)) * 12 + Number(month.slice(5, 7));

/** The package of a plan and its place in it (from 0); none beyond the package. */
function planPackage(state: CrmState, assignment: PlanAssignment) {
  if (assignment.guidedCategory) return undefined;
  const student = state.students.find((s) => s.id === assignment.studentId);
  if (assignment.startsOn) {
    // Four-week cycles: the price is split over the included plans, in start order.
    const sub = subscriptionForAssignment(
      student?.onlineSubscriptions,
      assignment,
    );
    if (!sub) return undefined;
    const position = byStart(
      assignmentsInPeriod(state.assignments ?? [], assignment.studentId, sub),
    ).findIndex((a) => a.id === assignment.id);
    // Plans delivered before the CRM come first in the package.
    const index = position < 0 ? -1 : position + (sub.plansBefore ?? 0);
    return index < 0 || index >= includedPlans(sub)
      ? undefined
      : { sub, index };
  }
  const sub = subscriptionForMonth(
    student?.onlineSubscriptions,
    assignment.month,
  );
  if (!sub) return undefined;
  const index =
    monthNumber(assignment.month) - monthNumber(sub.startsOn.slice(0, 7));
  return { sub, index };
}

/**
 * Value of a plan: the price of its package spread over the included plans.
 * The cents that do not divide evenly go to the first ones, so the values
 * always add up to the price.
 */
export function planValue(state: CrmState, assignment: PlanAssignment) {
  const found = planPackage(state, assignment);
  if (!found) return 0;
  const { sub, index } = found;
  const plans = includedPlans(sub);
  const share = Math.floor(sub.price / plans);
  return share + (index >= 0 && index < sub.price - share * plans ? 1 : 0);
}

export interface PlanRow {
  assignmentId: string;
  studentId: string;
  studentName: string;
  title: string;
  coachId?: string;
  /** Length of the client's package and place in it, from 1. */
  package?: { months: number; number: number };
  value: number;
  compensation: number;
}
/** Monthly plans with their value and the compensation of the coach following them. */
export function planRows(state: CrmState, month: string): PlanRow[] {
  return activePlans(state.assignments)
    .filter((a) => a.month === month && !a.guidedCategory)
    .flatMap((a) => {
      const student = state.students.find((s) => s.id === a.studentId);
      if (!student) return [];
      const coachId = assignmentCoachId(state, a);
      const fees = state.admins.find((m) => m.id === coachId)?.compensationFees;
      const found = planPackage(state, a);
      return [
        {
          assignmentId: a.id,
          studentId: student.id,
          studentName: name(student),
          title: a.snapshot.title,
          ...(coachId ? { coachId } : {}),
          ...(found
            ? {
                package: {
                  months: found.sub.durationMonths,
                  number: found.index + 1,
                },
              }
            : {}),
          value: planValue(state, a),
          // A fixed amount for each program, by length of the package.
          compensation: found ? (fees?.[found.sub.durationMonths] ?? 0) : 0,
        },
      ];
    })
    .toSorted((a, b) => a.studentName.localeCompare(b.studentName, "it"));
}

export interface CoachCompensation {
  coachId: string;
  coachName: string;
  fees?: ProgramFees;
  plans: number;
  compensation: number;
}
export function compensations(
  state: CrmState,
  month: string,
): CoachCompensation[] {
  const rows = planRows(state, month);
  return state.admins
    .map((coach) => {
      const own = rows.filter((r) => r.coachId === coach.id);
      return {
        coachId: coach.id,
        coachName: coach.name,
        ...(coach.compensationFees ? { fees: coach.compensationFees } : {}),
        plans: own.length,
        compensation: own.reduce((s, r) => s + r.compensation, 0),
      };
    })
    .filter((c) => c.plans > 0 || c.fees);
}

export interface OnlinePayment {
  date: string;
  studentId: string;
  studentName: string;
  amount: number;
  /** What was paid: the coaching package, a guided program or merchandise. */
  item: string;
  by?: string;
}
export interface OnlineMonth {
  activeSubscriptions: number;
  newSubscriptions: number;
  sold: number;
  collected: number;
  /** Still to collect on every subscription, today. */
  open: number;
  plans: number;
  planValue: number;
  compensation: number;
  /** Coaching online packages. */
  payments: OnlinePayment[];
  /** Guided programs: bought on the website or by subscription. */
  guided: OnlinePayment[];
  /** Website merchandise: to invoice, but not part of the coaching figures. */
  merchandise: OnlinePayment[];
}
export function onlineMonth(state: CrmState, month: string): OnlineMonth {
  const subs = state.students.flatMap((student) =>
    (student.onlineSubscriptions ?? []).map((sub) => ({ student, sub })),
  );
  const rows = planRows(state, month);
  const inMonth = (
    list: (
      student: CrmStudent,
    ) => Omit<OnlinePayment, "studentId" | "studentName">[],
  ): OnlinePayment[] =>
    state.students
      .flatMap((student) =>
        list(student)
          .filter((p) => romeMonth(p.date) === month)
          .map(({ by, ...p }) => ({
            ...p,
            studentId: student.id,
            studentName: name(student),
            ...(by ? { by } : {}),
          })),
      )
      .toSorted((a, b) => b.date.localeCompare(a.date));
  const payments = inMonth((student) => [
    ...(student.onlineSubscriptions ?? []).flatMap((sub) =>
      (sub.payments ?? []).map((p) => ({
        date: p.date,
        amount: p.amount,
        item: `Coaching online ${sub.durationMonths} mesi`,
        by: p.by,
      })),
    ),
    // Archiving a package does not undo the money already received.
    ...archivedOf(student, "subscription").flatMap(({ record }) =>
      (record.payments ?? []).map((p) => ({
        date: p.date,
        amount: p.amount,
        item: `Coaching online ${record.durationMonths} mesi · archiviato`,
        by: p.by,
      })),
    ),
  ]);
  const fromShop = (p: ReturnType<typeof guidedPayments>[number]) => ({
    ...p,
    by: shopName,
  });
  const guided = inMonth((s) => [
    ...guidedPayments(s).map(fromShop),
    ...subscriptionPayments(s).map((p) => ({ ...p, by: stripeName })),
  ]);
  const merchandise = inMonth((s) => merchandisePayments(s).map(fromShop));
  return {
    activeSubscriptions: subs.filter(
      ({ sub }) =>
        sub.startsOn.slice(0, 7) <= month && month <= sub.endsOn.slice(0, 7),
    ).length,
    newSubscriptions: subs.filter(({ sub }) => sub.startsOn.startsWith(month))
      .length,
    sold: subs
      .filter(({ sub }) => sub.startsOn.startsWith(month))
      .reduce((s, { sub }) => s + sub.price, 0),
    collected: [...payments, ...guided].reduce((s, p) => s + p.amount, 0),
    open: subs.reduce((s, { sub }) => s + subscriptionOpen(sub), 0),
    plans: rows.length,
    planValue: rows.reduce((s, r) => s + r.value, 0),
    compensation: rows.reduce((s, r) => s + r.compensation, 0),
    payments,
    guided,
    merchandise,
  };
}

export interface VenueMonth {
  venue: LessonVenue;
  label: string;
  groupLessons: number;
  individualLessons: number;
  attendances: number;
  /** Amount due for the month's lessons (pack lessons at their pack share). */
  accrued: number;
}
export interface LessonsMonth {
  venues: VenueMonth[];
  packsSold: number;
  packsAmount: number;
  collected: number;
  open: number;
}
export function lessonsMonth(state: CrmState, month: string): LessonsMonth {
  const wallets = state.students.map((s) => s.lessonWallet ?? emptyWallet);
  const lessons = wallets.flatMap((w) =>
    w.lessons.filter((l) => romeMonth(l.startsAt) === month),
  );
  const venues = (Object.keys(lessonVenues) as LessonVenue[]).map((venue) => {
    const here = lessons.filter((l) => l.venue === venue);
    const individual = here.filter(isIndividualLesson);
    const group = here.filter((l) => !isIndividualLesson(l));
    return {
      venue,
      label: lessonVenues[venue],
      groupLessons: new Set(group.map((l) => l.id)).size,
      individualLessons: individual.length,
      attendances: here.length,
      accrued: here.reduce(
        (s, l) => s + (l.creditId ? (l.allocatedPrice ?? 0) : l.price),
        0,
      ),
    };
  });
  const packs = wallets.flatMap((w) =>
    w.credits.filter((c) => romeMonth(c.purchasedAt) === month),
  );
  const collected = wallets
    .flatMap((w) => [
      ...[...w.credits, ...w.lessons].flatMap((item) => item.payments),
      ...(w.advances ?? []),
    ])
    .filter((p) => romeMonth(p.date) === month)
    .reduce((s, p) => s + p.amount, 0);
  return {
    venues,
    packsSold: packs.length,
    packsAmount: packs.reduce((s, c) => s + c.price, 0),
    collected,
    open: wallets.reduce((s, w) => s + outstandingAmount(w), 0),
  };
}

/** Months with any accounting activity, newest first, always including today's. */
export function accountingMonths(state: CrmState, today: string) {
  const months = new Set<string>([today.slice(0, 7)]);
  for (const s of state.students) {
    for (const sub of s.onlineSubscriptions ?? []) {
      months.add(sub.startsOn.slice(0, 7));
      for (const p of sub.payments ?? []) months.add(romeMonth(p.date));
    }
    for (const p of [
      ...guidedPayments(s),
      ...subscriptionPayments(s),
      ...merchandisePayments(s),
    ])
      months.add(romeMonth(p.date));
    for (const { record } of archivedOf(s, "subscription"))
      for (const p of record.payments ?? []) months.add(romeMonth(p.date));
    const w = s.lessonWallet;
    if (w)
      for (const item of [...w.credits, ...w.lessons]) {
        months.add(
          romeMonth("purchasedAt" in item ? item.purchasedAt : item.startsAt),
        );
        for (const p of item.payments) months.add(romeMonth(p.date));
      }
    for (const a of w?.advances ?? []) months.add(romeMonth(a.date));
  }
  for (const a of state.assignments ?? []) months.add(a.month);
  return [...months]
    .filter((m) => m <= today.slice(0, 7))
    .toSorted()
    .reverse();
}
