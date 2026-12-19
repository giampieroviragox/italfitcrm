import { putAside } from "./archived-records.ts";
import { z } from "zod";
import {
  normalize,
  validDate,
  type CrmState,
  type CrmStudent,
} from "./model.ts";
import type { PlanAssignment } from "./fitness-model.ts";
import { coachName } from "./student-coach.ts";
import { assignmentPeriod } from "./plan-cycles.ts";
import { receipt, type Receipt, type ReceiptInput } from "./lesson-wallet.ts";

/** Online coaching subscriptions: each month of the period includes one four-week plan. */
const cents = z.number().int().min(0).max(10_000_000);
const identifier = z.string().min(1).max(200);
const timestamp = z.iso.datetime({ offset: true });
const day = z.string().refine(validDate, "Data non valida.");
export const coachingDurations = [3, 6, 12] as const;
export type CoachingDuration = (typeof coachingDurations)[number];
const duration = z.union([z.literal(3), z.literal(6), z.literal(12)]);
/** What a coach earns for each program, by length of the client's package. */
export type ProgramFees = Record<CoachingDuration, number>;
const fee = z.number().int().min(0).max(1_000_000);
/** «30 € · 25 € · 15 €», for packages of 3, 6 and 12 months. */
export const feesLabel = (fees: ProgramFees) =>
  coachingDurations
    .map((d) => `${(fees[d] / 100).toLocaleString("it-IT")} €`)
    .join(" · ");
export const programFees = z.object({ 3: fee, 6: fee, 12: fee });
/** Listino Coaching online, in centesimi. */
export const coachingPrices: Record<CoachingDuration, number> = {
  3: 39_000,
  6: 69_000,
  12: 129_000,
};

const subscriptionFields = {
  durationMonths: duration,
  startsOn: day,
  endsOn: day,
  coachId: identifier,
  price: cents,
};
const subscriptionPayment = z.object({
  amount: cents.min(1),
  date: timestamp,
  /** Team member who registered it. */
  by: z.string().max(120).optional(),
  /** Set when the payment comes from an approved student receipt. */
  receiptId: identifier.optional(),
});
/** Receipts a student uploads for online coaching payments. */
export const onlineReceipts = z.array(receipt).max(500);
export const onlineSubscription = z.object({
  ...subscriptionFields,
  id: identifier,
  createdAt: timestamp,
  payments: z.array(subscriptionPayment).max(200).optional(),
  /**
   * Plans of this package delivered before the CRM (imported clients): they
   * count toward the included plans although they are not assigned here.
   */
  plansBefore: z.number().int().min(0).max(12).optional(),
  /**
   * Coach of single programs of the package, by number («Programma 2 di 3»):
   * the coach belongs to the program, `coachId` is only the default one.
   */
  programCoaches: z
    .record(z.string().regex(/^[1-9]\d?$/), identifier)
    .optional(),
  /** Website order (WooCommerce) that created it: the same order is applied once. */
  orderId: z.string().min(1).max(40).optional(),
});
export type OnlineSubscription = z.infer<typeof onlineSubscription>;
export const onlineSubscriptions = z.array(onlineSubscription).max(200);
const subscriptionInput = z.object(subscriptionFields);
export type OnlineSubscriptionInput = z.infer<typeof subscriptionInput>;

export const coachingCommand = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("create"),
    studentId: identifier,
    subscription: subscriptionInput,
  }),
  z.object({
    action: z.literal("update"),
    studentId: identifier,
    subscriptionId: identifier,
    subscription: subscriptionInput,
  }),
  z.object({
    /** Sets the package aside: it stops counting and can be restored. */
    action: z.literal("archive"),
    studentId: identifier,
    subscriptionId: identifier,
  }),
  z.object({
    /** Gives one program of the package to a coach, prepared or not. */
    action: z.literal("programCoach"),
    studentId: identifier,
    subscriptionId: identifier,
    number: z.number().int().min(1).max(99),
    coachId: identifier,
  }),
  z.object({
    action: z.literal("payment"),
    studentId: identifier,
    subscriptionId: identifier,
    amount: cents.min(1),
    /** Day the money arrived (Europe/Rome); defaults to today. */
    paidOn: day.optional(),
  }),
  z.object({
    /** Corrects the day of a registered payment, found by its current date and amount. */
    action: z.literal("paymentDate"),
    studentId: identifier,
    subscriptionId: identifier,
    at: timestamp,
    amount: cents.min(1),
    paidOn: day,
  }),
  z.object({
    action: z.literal("review"),
    studentId: identifier,
    receiptId: identifier,
    decision: z.enum(["approve", "reject"]),
    /** Amount actually received; defaults to the declared one. */
    amount: cents.min(1).optional(),
    reason: z.string().trim().max(500).optional(),
  }),
]);
export const subscriptionPaid = (s: Pick<OnlineSubscription, "payments">) =>
  (s.payments ?? []).reduce((sum, p) => sum + p.amount, 0);
export const subscriptionOpen = (
  s: Pick<OnlineSubscription, "payments" | "price">,
) => Math.max(0, s.price - subscriptionPaid(s));
export type CoachingCommand = z.infer<typeof coachingCommand>;

const utc = (value: string) => new Date(`${value}T12:00:00Z`);
const iso = (date: Date) => date.toISOString().slice(0, 10);
const romeDay = (date: Date) =>
  new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Rome" }).format(date);

/**
 * Timestamp of a payment received on `paidOn` (Europe/Rome), so accounting
 * counts it in the month the money arrived. Today keeps the current time; a
 * past day is stored at midday in Rome.
 */
export function paymentTimestamp(paidOn: string | undefined, now: Date) {
  const today = romeDay(now);
  if (!paidOn || paidOn === today) return now.toISOString();
  if (paidOn > today)
    throw new Error("La data dell’incasso non può essere nel futuro.");
  return `${paidOn}T11:00:00.000Z`;
}

/** Suggested day for a new payment: the subscription start for the first one, if already begun. */
export function defaultPaymentDay(
  subscription: Pick<OnlineSubscription, "startsOn" | "payments">,
  today: string,
) {
  return !subscription.payments?.length && subscription.startsOn < today
    ? subscription.startsOn
    : today;
}

/**
 * Last day of a package: «3 mesi» are 3 programs of 4 weeks, so the package
 * ends with its last cycle and a renewal starts exactly on the next one
 * (14/12/2026; calendar months left the next cycle inside the old package).
 */
export function defaultEndDate(startsOn: string, months: number) {
  const end = utc(startsOn);
  end.setUTCDate(end.getUTCDate() + months * 28 - 1);
  return iso(end);
}

/**
 * Last day covered by renewals that follow a package without a gap (within a
 * week): undefined when the client has not renewed yet.
 */
export function renewedUntil(
  subscriptions: OnlineSubscription[] | undefined,
  current: Pick<OnlineSubscription, "endsOn">,
) {
  let end = current.endsOn;
  let renewed: string | undefined;
  for (const s of (subscriptions ?? []).toSorted((a, b) =>
    a.startsOn.localeCompare(b.startsOn),
  ))
    if (s.startsOn > end && daysBetween(end, s.startsOn) <= 7) {
      end = s.endsOn;
      renewed = end;
    }
  return renewed;
}
export function nextDay(value: string) {
  const date = utc(value);
  date.setUTCDate(date.getUTCDate() + 1);
  return iso(date);
}
export function daysBetween(from: string, to: string) {
  return Math.round((+utc(to) - +utc(from)) / 86_400_000);
}

export type SubscriptionStatus = "upcoming" | "active" | "expiring" | "expired";
export const subscriptionStatusLabels: Record<SubscriptionStatus, string> = {
  upcoming: "Da iniziare",
  active: "Attivo",
  expiring: "In scadenza",
  expired: "Scaduto",
};
/** Days before the end date when a subscription is flagged for renewal. */
export const expiringWithinDays = 14;
export function subscriptionStatus(
  subscription: Pick<OnlineSubscription, "startsOn" | "endsOn">,
  today: string,
): SubscriptionStatus {
  if (today < subscription.startsOn) return "upcoming";
  if (today > subscription.endsOn) return "expired";
  return daysBetween(today, subscription.endsOn) < expiringWithinDays
    ? "expiring"
    : "active";
}

/** One four-week cycle for each month purchased. */
export const includedPlans = (s: Pick<OnlineSubscription, "durationMonths">) =>
  s.durationMonths;
/** Plans of a package already used: assigned in the CRM plus those delivered before it. */
export const plansDelivered = (
  assigned: readonly unknown[],
  s: Pick<OnlineSubscription, "plansBefore">,
) => assigned.length + (s.plansBefore ?? 0);

/** Personalized plans whose cycle starts inside the subscription period. */
export function assignmentsInPeriod(
  assignments: PlanAssignment[],
  studentId: string,
  s: Pick<OnlineSubscription, "startsOn" | "endsOn">,
) {
  return assignments.filter((a) => {
    if (a.studentId !== studentId || a.guidedCategory || a.archivedAt)
      return false;
    if (!a.startsOn)
      return (
        a.month >= s.startsOn.slice(0, 7) && a.month <= s.endsOn.slice(0, 7)
      );
    const start = assignmentPeriod(a).startsOn;
    return s.startsOn <= start && start <= s.endsOn;
  });
}

/** A program of a package: delivered before the CRM, assigned, or still to prepare. */
export interface PackageSlot {
  /** 1-based, «Programma 2 di 3». */
  number: number;
  total: number;
  startsOn: string;
  endsOn: string;
  assignment?: PlanAssignment;
  /** Delivered before the CRM (plansBefore). */
  before?: boolean;
}

/**
 * The programs of a package, one per four-week cycle: a package of 3 months
 * holds 3 programs. Assigned plans fill them in order; the empty ones follow
 * the last cycle.
 */
export function packageSlots(
  assignments: PlanAssignment[],
  studentId: string,
  s: Pick<
    OnlineSubscription,
    "startsOn" | "endsOn" | "durationMonths" | "plansBefore"
  >,
): PackageSlot[] {
  const total = includedPlans(s);
  const assigned = assignmentsInPeriod(assignments, studentId, s).toSorted(
    (a, b) =>
      assignmentPeriod(a).startsOn.localeCompare(assignmentPeriod(b).startsOn),
  );
  const before = Math.min(s.plansBefore ?? 0, total);
  const cycle = (from: string) => {
    const end = utc(from);
    end.setUTCDate(end.getUTCDate() + 27);
    return iso(end);
  };
  const after = (day: string) => {
    const next = utc(day);
    next.setUTCDate(next.getUTCDate() + 1);
    return iso(next);
  };
  const slots: PackageSlot[] = [];
  let cursor = s.startsOn;
  const count = Math.max(total, before + assigned.length);
  for (let i = 0; i < count; i++) {
    const assignment = i >= before ? assigned[i - before] : undefined;
    const period = assignment
      ? assignmentPeriod(assignment)
      : { startsOn: cursor, endsOn: cycle(cursor) };
    slots.push({
      number: i + 1,
      total,
      ...period,
      ...(assignment ? { assignment } : {}),
      ...(i < before ? { before: true } : {}),
    });
    cursor = after(period.endsOn);
  }
  return slots;
}

/** Coach of a program of the package, by its number. */
export const programCoachId = (
  s: Pick<OnlineSubscription, "coachId" | "programCoaches">,
  number: number,
) => s.programCoaches?.[String(number)] ?? s.coachId;

/** Who follows the programs of a package, except those before the CRM. */
export function packageCoachIds(
  state: CrmState,
  studentId: string,
  s: OnlineSubscription,
) {
  const ids = packageSlots(state.assignments ?? [], studentId, s).flatMap(
    (slot) => {
      if (slot.before) return [];
      const id = slot.assignment
        ? assignmentCoachId(state, slot.assignment)
        : programCoachId(s, slot.number);
      return id ? [id] : [];
    },
  );
  return [...new Set(ids.length ? ids : [s.coachId])];
}

/** Where a plan sits in the client's packages: «Programma 2 di 3». */
export function packagePlace(
  assignment: PlanAssignment,
  assignments: PlanAssignment[],
  subscriptions: OnlineSubscription[] | undefined,
) {
  if (assignment.guidedCategory) return undefined;
  for (const s of subscriptions ?? []) {
    const slot = packageSlots(assignments, assignment.studentId, s).find(
      (x) => x.assignment?.id === assignment.id,
    );
    if (slot)
      return {
        number: slot.number,
        total: slot.total,
        durationMonths: s.durationMonths,
      };
  }
  return undefined;
}

/** The subscription that matters today: the running one, else the next, else the latest. */
export function currentSubscription(
  subscriptions: OnlineSubscription[] | undefined,
  today: string,
) {
  const list = subscriptions ?? [];
  return (
    list.find((s) => s.startsOn <= today && today <= s.endsOn) ??
    list
      .filter((s) => s.startsOn > today)
      .toSorted((a, b) => a.startsOn.localeCompare(b.startsOn))[0] ??
    list.toSorted((a, b) => b.endsOn.localeCompare(a.endsOn))[0]
  );
}

/** The subscription a plan month belongs to: the one running mid-month, else any touching it. */
export function subscriptionForMonth(
  subscriptions: OnlineSubscription[] | undefined,
  month: string,
) {
  const touching = (subscriptions ?? []).filter(
    (s) => s.startsOn.slice(0, 7) <= month && month <= s.endsOn.slice(0, 7),
  );
  const middle = `${month}-15`;
  return (
    touching.find((s) => s.startsOn <= middle && middle <= s.endsOn) ??
    touching[0]
  );
}

/** The subscription running on a day. */
export function subscriptionForDate(
  subscriptions: OnlineSubscription[] | undefined,
  day: string,
) {
  return (subscriptions ?? []).find(
    (s) => s.startsOn <= day && day <= s.endsOn,
  );
}
/** The subscription of a plan: the one running when its cycle starts (older plans: by month). */
export function subscriptionForAssignment(
  subscriptions: OnlineSubscription[] | undefined,
  assignment: Pick<PlanAssignment, "month" | "startsOn">,
) {
  return assignment.startsOn
    ? subscriptionForDate(subscriptions, assignment.startsOn)
    : subscriptionForMonth(subscriptions, assignment.month);
}

/** The team member matching the student's reference coach, by name. */
export function referenceCoachId(state: CrmState, student: CrmStudent) {
  const name = normalize(coachName(student.coach));
  return state.admins.find((a) => normalize(coachName(a.name)) === name)?.id;
}

/**
 * Coach of a plan starting on a day (or in a month): the one chosen for that
 * program of the package, else the package default, else the reference coach.
 */
export function defaultPlanCoachId(
  state: CrmState,
  student: CrmStudent,
  dayOrMonth: string | undefined,
) {
  const subscription = !dayOrMonth
    ? undefined
    : dayOrMonth.length === 7
      ? subscriptionForMonth(student.onlineSubscriptions, dayOrMonth)
      : subscriptionForDate(student.onlineSubscriptions, dayOrMonth);
  if (!subscription || !dayOrMonth) return referenceCoachId(state, student);
  const day = dayOrMonth.length === 7 ? `${dayOrMonth}-01` : dayOrMonth;
  const earlier = assignmentsInPeriod(
    state.assignments ?? [],
    student.id,
    subscription,
  ).filter((a) => assignmentPeriod(a).startsOn < day);
  return programCoachId(
    subscription,
    plansDelivered(earlier, subscription) + 1,
  );
}

/** Coach who follows (and is credited for) an assigned plan. */
export function assignmentCoachId(state: CrmState, assignment: PlanAssignment) {
  if (assignment.coachId) return assignment.coachId;
  const student = state.students.find((s) => s.id === assignment.studentId);
  return student
    ? defaultPlanCoachId(
        state,
        student,
        assignment.startsOn ?? assignment.month,
      )
    : undefined;
}

/** A package already covering some of the days of another one. */
export const overlappingSubscription = (
  list: OnlineSubscription[] | undefined,
  period: Pick<OnlineSubscription, "startsOn" | "endsOn">,
) =>
  list?.find((s) => s.startsOn <= period.endsOn && period.startsOn <= s.endsOn);

function validInput(
  state: CrmState,
  student: CrmStudent,
  input: OnlineSubscriptionInput,
  ignoreId?: string,
) {
  if (input.endsOn < input.startsOn)
    throw new Error("La scadenza deve essere successiva alla data di inizio.");
  if (daysBetween(input.startsOn, input.endsOn) > 3 * 366)
    throw new Error("Il periodo non può superare tre anni.");
  if (!state.admins.some((admin) => admin.id === input.coachId))
    throw new Error("Seleziona un coach del team.");
  const overlap = overlappingSubscription(
    student.onlineSubscriptions?.filter((s) => s.id !== ignoreId),
    input,
  );
  if (overlap)
    throw new Error(
      `Il periodo si sovrappone a un abbonamento esistente (${overlap.startsOn} → ${overlap.endsOn}).`,
    );
}

function setProgramCoach(
  state: CrmState,
  student: CrmStudent,
  {
    subscriptionId,
    number,
    coachId,
  }: Extract<CoachingCommand, { action: "programCoach" }>,
): CrmState {
  const subscription = student.onlineSubscriptions?.find(
    (s) => s.id === subscriptionId,
  );
  const slot =
    subscription &&
    packageSlots(state.assignments ?? [], student.id, subscription).find(
      (s) => s.number === number,
    );
  if (!slot)
    throw new Error("Il programma non esiste più. Ricarica e riprova.");
  if (slot.before)
    throw new Error("Questo programma è stato consegnato prima del CRM.");
  if (!state.admins.some((admin) => admin.id === coachId))
    throw new Error("Seleziona un coach del team.");
  return {
    ...state,
    students: state.students.map((s) =>
      s.id === student.id
        ? {
            ...s,
            onlineSubscriptions: s.onlineSubscriptions!.map((x) =>
              x.id === subscriptionId
                ? {
                    ...x,
                    programCoaches: {
                      ...x.programCoaches,
                      [String(number)]: coachId,
                    },
                  }
                : x,
            ),
          }
        : s,
    ),
    assignments: slot.assignment
      ? state.assignments!.map((a) =>
          a.id === slot.assignment!.id ? { ...a, coachId } : a,
        )
      : state.assignments,
  };
}

export function applyCoachingCommand(
  state: CrmState,
  command: CoachingCommand,
  now = new Date(),
  actorName?: string,
): CrmState {
  const student = state.students.find((s) => s.id === command.studentId);
  if (!student) throw new Error("Studente non disponibile.");
  if (student.archived)
    throw new Error("Ripristina lo studente prima di gestire l’abbonamento.");
  if (command.action === "review")
    return reviewOnlineReceipt(state, student, command, now, actorName);
  if (command.action === "programCoach")
    return setProgramCoach(state, student, command);
  const current = student.onlineSubscriptions ?? [];
  let next: OnlineSubscription[];
  let aside: Pick<CrmStudent, "archivedRecords"> = {};
  if (command.action === "create") {
    validInput(state, student, command.subscription);
    next = [
      ...current,
      {
        ...command.subscription,
        id: crypto.randomUUID(),
        createdAt: now.toISOString(),
      },
    ];
  } else {
    const existing = current.find((s) => s.id === command.subscriptionId);
    if (!existing)
      throw new Error("L’abbonamento non esiste più. Ricarica e riprova.");
    if (command.action === "update") {
      validInput(state, student, command.subscription, existing.id);
      if (command.subscription.price < subscriptionPaid(existing))
        throw new Error(
          "Il prezzo non può essere inferiore a quanto già incassato.",
        );
      next = current.map((s) =>
        s.id === existing.id ? { ...s, ...command.subscription } : s,
      );
    } else if (command.action === "payment") {
      if (command.amount > subscriptionOpen(existing))
        throw new Error("L’importo supera quanto resta da incassare.");
      next = current.map((s) =>
        s.id === existing.id
          ? {
              ...s,
              payments: [
                ...(s.payments ?? []),
                {
                  amount: command.amount,
                  date: paymentTimestamp(command.paidOn, now),
                  ...(actorName ? { by: actorName } : {}),
                },
              ],
            }
          : s,
      );
    } else if (command.action === "paymentDate") {
      const payments = existing.payments ?? [];
      const index = payments.findIndex(
        (p) => p.date === command.at && p.amount === command.amount,
      );
      if (index < 0)
        throw new Error("L’incasso non esiste più. Aggiorna la pagina.");
      const date = paymentTimestamp(command.paidOn, now);
      // Same day: keep the original time instead of rewriting it.
      if (romeDay(new Date(date)) === romeDay(new Date(command.at)))
        return state;
      next = current.map((s) =>
        s.id === existing.id
          ? {
              ...s,
              payments: payments.map((p, i) =>
                i === index ? { ...p, date } : p,
              ),
            }
          : s,
      );
    } else {
      next = current.filter((s) => s.id !== existing.id);
      aside = putAside(student, "subscription", [existing], now, actorName);
    }
  }
  next = next.toSorted((a, b) => a.startsOn.localeCompare(b.startsOn));
  return {
    ...state,
    students: state.students.map((s) =>
      s.id === student.id ? { ...s, onlineSubscriptions: next, ...aside } : s,
    ),
  };
}

/** Still to collect on all of a student's online coaching subscriptions. */
export const coachingOutstanding = (
  student: Pick<CrmStudent, "onlineSubscriptions">,
) =>
  (student.onlineSubscriptions ?? []).reduce(
    (sum, s) => sum + subscriptionOpen(s),
    0,
  );

const maxPendingOnlineReceipts = 20;
/** A student declares a payment for online coaching, with its receipt. */
export function submitOnlineReceipt(
  state: CrmState,
  studentId: string,
  input: ReceiptInput,
  file: Receipt["file"],
  today: string,
  now = new Date(),
  id: string = crypto.randomUUID(),
): CrmState {
  const student = state.students.find(
    (s) => s.id === studentId && !s.archived && !s.accessDisabled,
  );
  if (!student) throw new Error("Studente non disponibile.");
  if (input.paidOn > today)
    throw new Error("La data del pagamento non può essere nel futuro.");
  if (input.method !== "contanti" && !file)
    throw new Error("Allega la ricevuta o lo screenshot del pagamento.");
  const receipts = student.onlineReceipts ?? [];
  if (
    receipts.filter((r) => r.status === "pending").length >=
    maxPendingOnlineReceipts
  )
    throw new Error("Hai già molti pagamenti in attesa di verifica.");
  const entry: Receipt = {
    ...input,
    note: input.note.trim(),
    id,
    ...(file ? { file } : {}),
    submittedAt: now.toISOString(),
    status: "pending",
  };
  return {
    ...state,
    students: state.students.map((s) =>
      s.id === studentId ? { ...s, onlineReceipts: [...receipts, entry] } : s,
    ),
  };
}

/** Approve once (spreading the amount over open subscriptions, oldest first) or reject. */
function reviewOnlineReceipt(
  state: CrmState,
  student: CrmStudent,
  command: Extract<CoachingCommand, { action: "review" }>,
  now: Date,
  reviewer?: string,
): CrmState {
  const receipt = student.onlineReceipts?.find(
    (r) => r.id === command.receiptId,
  );
  if (!receipt)
    throw new Error("Il pagamento non esiste più. Aggiorna la pagina.");
  if (receipt.status !== "pending")
    throw new Error("Questo pagamento è già stato verificato.");
  const reviewed: Receipt = {
    ...receipt,
    status: command.decision === "approve" ? "approved" : "rejected",
    reviewedAt: now.toISOString(),
    ...(reviewer ? { reviewedBy: reviewer } : {}),
    ...(command.decision === "approve"
      ? { approvedAmount: command.amount ?? receipt.amount }
      : command.reason
        ? { rejectionReason: command.reason }
        : {}),
  };
  let subscriptions = student.onlineSubscriptions ?? [];
  if (command.decision === "approve") {
    let left = reviewed.approvedAmount!;
    if (left > coachingOutstanding(student))
      throw new Error(
        "L’importo supera quanto resta da incassare. Se è un rinnovo, crea prima il nuovo abbonamento in Coaching online e poi approva.",
      );
    const order = subscriptions
      .filter((s) => subscriptionOpen(s) > 0)
      .toSorted(
        (a, b) =>
          a.startsOn.localeCompare(b.startsOn) || a.id.localeCompare(b.id),
      )
      .map((s) => s.id);
    const shares = new Map<string, number>();
    for (const id of order) {
      if (!left) break;
      const share = Math.min(
        left,
        subscriptionOpen(subscriptions.find((s) => s.id === id)!),
      );
      shares.set(id, share);
      left -= share;
    }
    subscriptions = subscriptions.map((s) =>
      shares.has(s.id)
        ? {
            ...s,
            payments: [
              ...(s.payments ?? []),
              {
                amount: shares.get(s.id)!,
                // Counted in the month the student paid, not when it was checked.
                date: paymentTimestamp(
                  receipt.paidOn > romeDay(now) ? undefined : receipt.paidOn,
                  now,
                ),
                ...(reviewer ? { by: reviewer } : {}),
                receiptId: receipt.id,
              },
            ],
          }
        : s,
    );
  }
  return {
    ...state,
    students: state.students.map((s) =>
      s.id === student.id
        ? {
            ...s,
            onlineSubscriptions: subscriptions,
            onlineReceipts: (s.onlineReceipts ?? []).map((r) =>
              r.id === receipt.id ? reviewed : r,
            ),
          }
        : s,
    ),
  };
}
