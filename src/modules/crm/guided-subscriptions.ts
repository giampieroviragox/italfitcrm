import { z } from "zod";
import { latestBilling, type BillingDetails } from "./billing-details.ts";
import type { PlanAssignment, WorkoutPlan } from "./fitness-model.ts";
import { validDate, type CrmState, type CrmStudent } from "./model.ts";
import {
  activePlans,
  assignmentPeriod,
  cycleDays,
  cycleEnd,
  guidedBlock,
  guidedCategories,
  guidedLabel,
  nextBlockNumber,
  shiftDay,
  type GuidedCategory,
  type GuidedLevel,
} from "./plan-cycles.ts";
import { studentTierIds } from "./student-tiers.ts";

/**
 * Guided programs sold as a Stripe subscription (rules decided by the user on
 * 19/12/2026): each payment opens one four-week block. When a renewal fails
 * the program is hidden until it is paid; a cancelled subscription lasts until
 * the end of the weeks already paid. Stripe is the source of truth: the CRM
 * keeps a copy, rebuilt from Stripe at every notification.
 */
const isoDate = z.string().refine((v) => Number.isFinite(Date.parse(v)));
const category = z.enum(
  guidedCategories.map((c) => c.id) as [GuidedCategory, ...GuidedCategory[]],
);
const cents = z.number().int().min(0).max(10_000_000);
const guidedPayment = z.object({
  /** Stripe invoice. */
  id: z.string().min(1).max(100),
  amount: cents,
  date: isoDate,
  /** The block this payment opened; missing until it is published. */
  assignmentId: z.string().min(1).max(100).optional(),
  refunds: z
    .array(
      z.object({
        id: z.string().min(1).max(100),
        amount: cents,
        date: isoDate,
      }),
    )
    .max(50)
    .optional(),
});
export type GuidedPayment = z.infer<typeof guidedPayment>;
export const guidedSubscriptions = z
  .array(
    z.object({
      /** Stripe subscription. */
      id: z.string().min(1).max(100),
      customerId: z.string().min(1).max(100),
      category,
      status: z.enum(["active", "past_due", "ended"]),
      startedOn: z.string().refine(validDate),
      /** End of the weeks being paid: the next charge, if not cancelled. */
      periodEnd: isoDate,
      /** Cancelled: no more charges, open until this moment. */
      endsAt: isoDate.optional(),
      endedAt: isoDate.optional(),
      price: cents,
      payments: z.array(guidedPayment).max(500),
    }),
  )
  .max(50);
export type GuidedSubscription = z.infer<typeof guidedSubscriptions>[number];

export const stripeName = "Stripe";
export const priceLookupKey = (id: GuidedCategory) => `guided-${id}`;
export const romeDay = (at: string | Date) =>
  new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Rome" }).format(
    new Date(at),
  );
const dayDiff = (from: string, to: string) =>
  Math.round(
    (Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) /
      86_400_000,
  );

/** Still charging or trying to: Stripe would keep billing this student. */
export const isLive = (s: GuidedSubscription) => s.status !== "ended";
type WithSubscriptions = Pick<CrmStudent, "guidedSubscriptions">;
export const liveSubscription = (
  student: WithSubscriptions,
  id?: GuidedCategory,
) =>
  student.guidedSubscriptions?.find(
    (s) => isLive(s) && (!id || s.category === id),
  );
/** The subscription to show: the live one, else the latest. */
export const latestSubscription = (
  student: WithSubscriptions,
  id?: GuidedCategory,
) =>
  liveSubscription(student, id) ??
  (student.guidedSubscriptions ?? [])
    .filter((s) => !id || s.category === id)
    .toSorted((a, b) => a.startedOn.localeCompare(b.startedOn))
    .at(-1);

const refunded = (p: GuidedPayment) =>
  (p.refunds ?? []).reduce((sum, r) => sum + r.amount, 0);
const counts = (p: GuidedPayment) => refunded(p) < p.amount;

/** The renewal and its notice are minutes apart: never close the area in between. */
const renewalSlack = 24 * 3_600_000;
/**
 * Whether the student may open the blocks of a program. Who never subscribed
 * through Stripe, or was enrolled again by the team, is not limited.
 */
export function guidedOpen(
  student: Pick<CrmStudent, "guidedSubscriptions" | "guidedPrograms">,
  assignments: readonly PlanAssignment[] | undefined,
  id: GuidedCategory,
  now = new Date(),
) {
  const mine = (student.guidedSubscriptions ?? []).filter(
    (s) => s.category === id,
  );
  if (!mine.length) return true;
  if (
    mine.some(
      (s) =>
        s.status === "active" &&
        now.getTime() < Date.parse(s.periodEnd) + renewalSlack,
    )
  )
    return true;
  // Weeks already paid stay open whatever happens to the subscription.
  const today = romeDay(now);
  const paid = new Set(
    mine.flatMap((s) =>
      s.payments.filter(counts).flatMap((p) => p.assignmentId ?? []),
    ),
  );
  if (
    activePlans(assignments).some(
      (a) => paid.has(a.id) && assignmentPeriod(a).endsOn >= today,
    )
  )
    return true;
  return (
    !mine.some(isLive) &&
    Boolean(student.guidedPrograms?.some((g) => g.category === id))
  );
}
/** Plans a student may not open now, because the subscription is not paid. */
export function closedAssignments(
  student: Pick<CrmStudent, "guidedSubscriptions" | "guidedPrograms">,
  assignments: readonly PlanAssignment[] | undefined,
  now = new Date(),
) {
  if (!student.guidedSubscriptions?.length) return new Set<string>();
  const closed = new Set(
    guidedCategories
      .map((c) => c.id)
      .filter((id) => !guidedOpen(student, assignments, id, now)),
  );
  return new Set(
    (assignments ?? [])
      .filter((a) => a.guidedCategory && closed.has(a.guidedCategory))
      .map((a) => a.id),
  );
}

/** A subscription as read from Stripe, with who bought it. */
export interface StripeSubscriptionData {
  id: string;
  customerId: string;
  category: GuidedCategory;
  status: GuidedSubscription["status"];
  startedAt: string;
  periodEnd: string;
  endsAt?: string;
  endedAt?: string;
  price: number;
  payments: GuidedPayment[];
  buyer: {
    /** Set by the server for a signed-in student. */
    studentId?: string;
    email: string;
    firstName: string;
    lastName: string;
    phone?: string;
    billing?: BillingDetails;
  };
}
export interface SyncResult {
  state: CrmState;
  studentId?: string;
  created: boolean;
  /** Payments the CRM did not know yet. */
  newPayments: number;
  /** Another live subscription of the same student: the team must look at it. */
  duplicate: boolean;
}

const track = (state: CrmState, studentId: string, id: GuidedCategory) =>
  (state.assignments ?? []).filter(
    (a) => a.studentId === studentId && a.guidedCategory === id,
  );
const latestLevel = (blocks: PlanAssignment[]): GuidedLevel =>
  activePlans(blocks)
    .toSorted((a, b) =>
      assignmentPeriod(a).startsOn.localeCompare(assignmentPeriod(b).startsOn),
    )
    .at(-1)?.level ?? "base";

/** A published block as given to one student for four weeks. */
export function blockAssignment(
  plan: WorkoutPlan,
  item: {
    studentId: string;
    category: GuidedCategory;
    level: GuidedLevel;
    startsOn: string;
  },
  now = new Date(),
): PlanAssignment {
  return {
    id: crypto.randomUUID(),
    studentId: item.studentId,
    planId: plan.id,
    month: item.startsOn.slice(0, 7),
    startsOn: item.startsOn,
    endsOn: cycleEnd(item.startsOn),
    guidedCategory: item.category,
    blockNumber: plan.blockNumber,
    level: item.level,
    createdAt: now.toISOString(),
    snapshot: structuredClone({
      title: plan.title,
      description: plan.description,
      sessions: plan.sessions,
      ...(plan.program ? { program: plan.program } : {}),
      ...(plan.intro ? { intro: plan.intro } : {}),
      ...(plan.weeks ? { weeks: plan.weeks } : {}),
      ...(plan.loadBasis ? { loadBasis: plan.loadBasis } : {}),
    }),
  };
}

/** Payments still waiting for their block, oldest first. */
export const owedPayments = (s: GuidedSubscription) =>
  isLive(s)
    ? s.payments
        .filter((p) => !p.assignmentId && counts(p))
        .toSorted((a, b) => a.date.localeCompare(b.date))
    : [];

/** Gives every paid payment its block, as far as blocks are published. */
function openPaidBlocks(
  state: CrmState,
  studentId: string,
  subscription: GuidedSubscription,
  now: Date,
): { state: CrmState; subscription: GuidedSubscription } {
  const id = subscription.category;
  const enrollment = state.students
    .find((s) => s.id === studentId)
    ?.guidedPrograms?.find((g) => g.category === id);
  let assignments = state.assignments ?? [];
  let payments = subscription.payments;
  for (const payment of owedPayments(subscription)) {
    const given = assignments.filter(
      (a) => a.studentId === studentId && a.guidedCategory === id,
    );
    const plan = guidedBlock(state.plans, id, nextBlockNumber(given));
    if (!plan) break;
    const last = activePlans(given)
      .map((a) => assignmentPeriod(a).endsOn)
      .toSorted()
      .at(-1);
    // From the payment, never over the block before, and for a block that came
    // out late from the day it was published: always four whole weeks.
    const startsOn = [
      romeDay(payment.date),
      ...(last ? [shiftDay(last, 1)] : []),
      ...(plan.publishedAt ? [romeDay(plan.publishedAt)] : []),
    ]
      .toSorted()
      .at(-1)!;
    const block = blockAssignment(
      plan,
      {
        studentId,
        category: id,
        level: enrollment?.level ?? latestLevel(given),
        startsOn,
      },
      now,
    );
    assignments = [...assignments, block];
    payments = payments.map((p) =>
      p.id === payment.id ? { ...p, assignmentId: block.id } : p,
    );
  }
  return payments === subscription.payments
    ? { state, subscription }
    : {
        state: { ...state, assignments },
        subscription: { ...subscription, payments },
      };
}

function mergePayments(old: GuidedPayment[], next: GuidedPayment[]) {
  const merged = new Map(old.map((p) => [p.id, p]));
  for (const p of next) {
    const before = merged.get(p.id);
    const refunds = new Map(
      [...(before?.refunds ?? []), ...(p.refunds ?? [])].map((r) => [r.id, r]),
    );
    merged.set(p.id, {
      ...before,
      id: p.id,
      amount: p.amount,
      date: p.date,
      ...(refunds.size ? { refunds: [...refunds.values()] } : {}),
    });
  }
  return [...merged.values()].toSorted((a, b) => a.date.localeCompare(b.date));
}

/**
 * Brings the CRM in line with a Stripe subscription: creates or updates the
 * client, the enrollment, the payments and the paid blocks. Repeating it, or
 * receiving the notifications in another order, gives the same result. Until
 * the first payment nothing enters the CRM.
 */
export function syncGuidedSubscription(
  state: CrmState,
  data: StripeSubscriptionData,
  { coachName, now }: { coachName: string; now: Date },
): SyncResult {
  const { buyer, category: id } = data;
  const email = buyer.email.trim().toLowerCase();
  const old =
    state.students.find((s) =>
      s.guidedSubscriptions?.some((x) => x.id === data.id),
    ) ??
    state.students.find((s) => s.id === buyer.studentId) ??
    state.students.find((s) => s.email.trim().toLowerCase() === email);
  const known = old?.guidedSubscriptions?.find((s) => s.id === data.id);
  const unchanged: SyncResult = {
    state,
    studentId: known ? old!.id : undefined,
    created: false,
    newPayments: 0,
    duplicate: false,
  };
  if (!known && !data.payments.length) return unchanged;
  const tier = state.tiers
    .filter((t) => !t.archived && t.entitlements?.guided)
    .toSorted(
      (a, b) =>
        Number(a.entitlements!.plans || a.entitlements!.lessons) -
        Number(b.entitlements!.plans || b.entitlements!.lessons),
    )[0];
  if (!tier) throw new Error("Tier Programma guidato non disponibile.");
  const tierIds = [
    ...new Set([
      ...(old ? studentTierIds(old) : []),
      // The tier may be changed by the team later: only a purchase adds it.
      ...(known ? [] : [tier.id]),
    ]),
  ];
  const payments = mergePayments(known?.payments ?? [], data.payments);
  const subscription: GuidedSubscription = {
    id: data.id,
    customerId: data.customerId,
    category: id,
    status: data.status,
    startedOn: romeDay(data.startedAt),
    periodEnd: data.periodEnd,
    ...(data.status !== "ended" && data.endsAt ? { endsAt: data.endsAt } : {}),
    ...(data.status === "ended"
      ? { endedAt: data.endedAt ?? now.toISOString() }
      : {}),
    price: data.price,
    payments,
  };
  const student: CrmStudent = old
    ? { ...old, tierIds, tierId: tierIds[0]! }
    : {
        id: crypto.randomUUID(),
        firstName: buyer.firstName || email.split("@")[0]!,
        lastName: buyer.lastName,
        email,
        coach: coachName,
        status: "active",
        tierId: tierIds[0]!,
        tierIds,
        joinedAt: subscription.startedOn,
        properties: {},
      };
  // Whoever pays again is a client again.
  if (!known && student.archived) student.archived = false;
  if (!student.phone && buyer.phone) student.phone = buyer.phone;
  const billing = latestBilling(student.billingDetails, buyer.billing);
  if (billing && !known) student.billingDetails = billing;
  const others = (student.guidedSubscriptions ?? []).filter(
    (s) => s.id !== data.id,
  );
  const enrolled = student.guidedPrograms ?? [];
  if (isLive(subscription) && !enrolled.some((g) => g.category === id))
    student.guidedPrograms = [
      ...enrolled,
      {
        category: id,
        startsOn: romeDay(payments[0]?.date ?? data.startedAt),
        level: latestLevel(track(state, student.id, id)),
      },
    ];
  // Only when it ends: later the team may enroll the student by hand.
  else if (
    !isLive(subscription) &&
    (!known || isLive(known)) &&
    !others.some((s) => isLive(s) && s.category === id)
  )
    student.guidedPrograms = enrolled.filter((g) => g.category !== id);

  const withStudent: CrmState = {
    ...state,
    students: old
      ? state.students.map((s) => (s.id === old.id ? student : s))
      : [student, ...state.students],
  };
  const opened = openPaidBlocks(withStudent, student.id, subscription, now);
  const next: CrmStudent = {
    ...student,
    guidedSubscriptions: [...others, opened.subscription],
  };
  return {
    state: {
      ...opened.state,
      students: opened.state.students.map((s) => (s.id === next.id ? next : s)),
    },
    studentId: next.id,
    created: !old,
    newPayments: payments.length - (known?.payments.length ?? 0),
    duplicate: isLive(subscription) && others.some(isLive),
  };
}

/** The block the next renewal has to open. */
export function nextPaidBlock(
  state: CrmState,
  studentId: string,
  subscription: GuidedSubscription,
) {
  const blockNumber =
    nextBlockNumber(track(state, studentId, subscription.category)) +
    owedPayments(subscription).length;
  return {
    blockNumber,
    plan: guidedBlock(state.plans, subscription.category, blockNumber),
  };
}

/** Renewals this close are checked against the published blocks. */
const checkAhead = 30 * 3_600_000;
/**
 * When the next charge has to move, its new moment. A block that started late
 * (late payment, late publication) still lasts four weeks; and nobody is
 * charged for a block that is not published: the renewal waits a day at a time.
 */
export function renewalShift(
  state: CrmState,
  studentId: string,
  subscription: GuidedSubscription,
  now = new Date(),
): { to: string; reason: "full-weeks" | "block-missing" } | undefined {
  const end = Date.parse(subscription.periodEnd);
  if (
    subscription.status !== "active" ||
    subscription.endsAt ||
    end <= now.getTime()
  )
    return undefined;
  const moved = (days: number) =>
    new Date(end + days * 86_400_000).toISOString();
  const paid = new Set(
    subscription.payments.flatMap((p) => p.assignmentId ?? []),
  );
  const last = activePlans(state.assignments)
    .filter((a) => paid.has(a.id))
    .map((a) => assignmentPeriod(a).startsOn)
    .toSorted()
    .at(-1);
  const late = last
    ? dayDiff(romeDay(subscription.periodEnd), shiftDay(last, cycleDays))
    : 0;
  // A day of difference only comes from the hour of the payment.
  if (late > 1) return { to: moved(late), reason: "full-weeks" };
  if (
    end - now.getTime() < checkAhead &&
    !nextPaidBlock(state, studentId, subscription).plan
  )
    return { to: moved(1), reason: "block-missing" };
  return undefined;
}

/** Payments and refunds for the accounts. */
export const subscriptionPayments = (student: WithSubscriptions) =>
  (student.guidedSubscriptions ?? []).flatMap((s) => {
    const item = `Programma guidato ${guidedLabel(s.category)}`;
    return s.payments.flatMap((p) => [
      { date: p.date, amount: p.amount, item },
      ...(p.refunds ?? []).map((r) => ({
        date: r.date,
        amount: -r.amount,
        item: `${item} · rimborso`,
      })),
    ]);
  });

export type SubscriptionPhase = "active" | "ending" | "past_due" | "ended";
export const subscriptionPhase = (s: GuidedSubscription): SubscriptionPhase =>
  s.status === "active" && s.endsAt ? "ending" : s.status;
export const subscriptionPhaseLabels: Record<SubscriptionPhase, string> = {
  active: "Attivo",
  ending: "Disdetto",
  past_due: "Pagamento non riuscito",
  ended: "Terminato",
};

/** What the student sees of their own subscription. */
export const studentSubscription = z.object({
  category,
  phase: z.enum(["active", "ending", "past_due", "ended"]),
  price: cents,
  /** Next charge or last day, by phase. */
  date: z.string().refine(validDate),
  /** The blocks can be opened now. */
  open: z.boolean(),
  payments: z.array(
    z.object({ id: z.string(), date: isoDate, amount: z.number().int() }),
  ),
});
export type StudentSubscription = z.infer<typeof studentSubscription>;
export function studentSubscriptionView(
  student: CrmStudent,
  assignments: readonly PlanAssignment[] | undefined,
  now = new Date(),
): StudentSubscription | undefined {
  const latest = latestSubscription(student);
  if (!latest) return undefined;
  return {
    category: latest.category,
    phase: subscriptionPhase(latest),
    price: latest.price,
    date: romeDay(latest.endedAt ?? latest.endsAt ?? latest.periodEnd),
    open: guidedOpen(student, assignments, latest.category, now),
    payments: (student.guidedSubscriptions ?? [])
      .flatMap((s) => s.payments)
      .flatMap((p) => [
        { id: p.id, date: p.date, amount: p.amount },
        ...(p.refunds ?? []).map((r) => ({
          id: r.id,
          date: r.date,
          amount: -r.amount,
        })),
      ])
      .toSorted((a, b) => b.date.localeCompare(a.date)),
  };
}
