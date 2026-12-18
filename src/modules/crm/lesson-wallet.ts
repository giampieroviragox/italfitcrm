import { putAside } from "./archived-records.ts";
import { z } from "zod";
import { validDate, type CrmState } from "./model.ts";
import type { Lesson } from "./fitness-model.ts";

const cents = z.number().int().min(0).max(10_000_000);
const positiveCents = cents.min(1);
const identifier = z.string().min(1).max(200);
const timestamp = z.iso.datetime({ offset: true });
const payment = z.object({
  amount: positiveCents,
  date: timestamp,
  /** Set when the payment comes from an approved student receipt. */
  receiptId: identifier.optional(),
});
const day = z.string().refine(validDate, "Data non valida.");
export const paymentMethods = {
  paypal: "PayPal",
  bonifico: "Bonifico",
  contanti: "Di persona",
} as const;
export const paymentMethod = z.enum(["paypal", "bonifico", "contanti"]);
export const receiptFileTypes = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/heic": "heic",
  "application/pdf": "pdf",
} as const;
/** Kept under the 4.5 MB request limit of the hosting platform. */
export const maxReceiptBytes = 4_000_000;
const receiptFile = z.object({
  path: z.string().min(1).max(300),
  name: z.string().min(1).max(200),
  type: z.enum(
    Object.keys(receiptFileTypes) as [keyof typeof receiptFileTypes],
  ),
  size: z.number().int().min(1).max(maxReceiptBytes),
});
/** What a student says the payment is for. */
export const receiptSubjects = {
  lessons: "Lezioni in sede",
  pack: "Pacchetto di lezioni",
  coaching: "Coaching online",
} as const;
export type ReceiptSubject = keyof typeof receiptSubjects;
export const receiptInput = z.object({
  what: z.enum(["lessons", "pack", "coaching"]).optional(),
  amount: positiveCents,
  method: paymentMethod,
  paidOn: day,
  note: z.string().trim().max(500),
});
export const receipt = receiptInput.extend({
  id: identifier,
  file: receiptFile.optional(),
  submittedAt: timestamp,
  status: z.enum(["pending", "approved", "rejected"]),
  reviewedAt: timestamp.optional(),
  reviewedBy: z.string().max(120).optional(),
  approvedAmount: positiveCents.optional(),
  rejectionReason: z.string().trim().max(500).optional(),
});
export type Receipt = z.infer<typeof receipt>;
export type ReceiptInput = z.infer<typeof receiptInput>;
export const receiptStatusLabels = {
  pending: "Da approvare",
  approved: "Approvato",
  rejected: "Rifiutato",
} as const;
export const lessonVenues = { milano: "Milano", monza: "Monza e Brianza" };
export const lessonVenue = z.enum(["milano", "monza"]);
export type LessonVenue = z.infer<typeof lessonVenue>;
const planFields = {
  name: z.string().trim().min(1).max(100),
  kind: z.enum(["package", "subscription"]),
  unit: z.enum(["minutes", "lessons"]),
  quantity: z.number().int().min(1).max(60_000),
  price: cents,
  individual: z.boolean(),
  venue: lessonVenue.optional(),
};
const lessonCredit = z.object({
  ...planFields,
  id: identifier,
  purchasedAt: timestamp,
  /** Last day of validity (Rome). Informational: older packs have none. */
  expiresAt: day.optional(),
  /** Minutes or lessons already used before the pack entered the CRM. */
  usedBefore: z.number().int().min(0).max(60_000).optional(),
  /** Hours or lessons the team added (+) or took away (−) by hand. */
  adjustments: z
    .array(
      z.object({
        id: identifier,
        amount: z.number().int().min(-60_000).max(60_000),
        reason: z.string().min(1).max(300),
        at: timestamp,
        by: z.string().max(200).optional(),
      }),
    )
    .max(200)
    .optional(),
  payments: z.array(payment),
});
export const lessonCharge = z.object({
  id: identifier,
  title: z.string(),
  startsAt: timestamp,
  minutes: z.number().int().min(1).max(1440),
  price: cents,
  creditId: identifier.optional(),
  allocatedPrice: cents.optional(),
  venue: lessonVenue,
  participants: z.number().int().min(1).max(200),
  /** A 1:1 lesson put on the calendar by the team, not a bookable period. */
  individual: z.literal(true).optional(),
  payments: z.array(payment),
});
export const lessonWallet = z.object({
  credits: z.array(lessonCredit),
  lessons: z.array(lessonCharge),
  receipts: z.array(receipt).max(500).optional(),
  /** Money received and not used yet: it pays the next open items by itself. */
  advances: z
    .array(
      payment.extend({
        id: identifier,
        /** Meant for a pack: it waits for one instead of paying lessons. */
        for: z.literal("pack").optional(),
      }),
    )
    .max(500)
    .optional(),
});
export type LessonWallet = z.infer<typeof lessonWallet>;
export type LessonCredit = z.infer<typeof lessonCredit>;
export type LessonCharge = z.infer<typeof lessonCharge>;
export const lessonSettlement = z.object({
  closedAt: timestamp,
  venue: lessonVenue,
  participants: z.number().int().min(0).max(200),
  /** Counted by the nightly job: everyone enrolled was taken as present. */
  auto: z.literal(true).optional(),
});
export type LessonSettlement = z.infer<typeof lessonSettlement>;
/**
 * How a lesson added by the team will be paid: from the student's pack or on
 * its own, at an agreed price per person (the list price when missing). It is
 * a choice made in advance: the settlement proposes it and can change it.
 */
export const lessonBilling = z.discriminatedUnion("from", [
  z.object({ from: z.literal("pack") }),
  z.object({ from: z.literal("price"), price: cents.optional() }),
]);
export type LessonBilling = z.infer<typeof lessonBilling>;
export const milanoPrivateCredit = {
  name: "Milano 1:1 · 10 ore + 1 in regalo",
  kind: "package",
  unit: "minutes",
  quantity: 660,
  price: 75_000,
  individual: true,
  venue: "milano",
} as const;

const tariffs: Record<LessonVenue, readonly number[]> = {
  milano: [7000, 5000, 4000, 3500, 3000, 2500, 2500, 2500],
  monza: [4000, 2500, 2000, 1500, 1500, 1500, 1500],
};

export function lessonPrice(
  venue: LessonVenue,
  participants: number,
  minutes: number,
) {
  if (venue === "milano" && minutes !== 60) return undefined;
  return tariffs[venue][participants - 1];
}

/** Venue of a lesson from its place, when it names one. */
export const venueOfLocation = (location: string): LessonVenue | undefined =>
  /milano/i.test(location)
    ? "milano"
    : /monza|brianza/i.test(location)
      ? "monza"
      : undefined;

/**
 * A bookable period with several places: a group lesson for whoever books it.
 * If in the end only one student comes, it counts as an individual lesson.
 */
export const isGroupPeriod = (
  lesson: Pick<Lesson, "availability" | "capacity">,
) => Boolean(lesson.availability) && lesson.capacity > 1;

/** 1:1 lessons: recorded by hand or put on the calendar by the team. */
export const isIndividualLesson = (
  lesson: Pick<LessonCharge, "id" | "individual" | "participants">,
) =>
  Boolean(lesson.individual) ||
  (lesson.id.startsWith("manual-") && lesson.participants === 1);

export const emptyWallet: LessonWallet = { credits: [], lessons: [] };

const romeDay = (when: Date | string) =>
  new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Rome" }).format(
    new Date(when),
  );
/** A year after the purchase, in Rome (29 February becomes 28 February). */
export function defaultExpiry(purchasedAt: Date | string) {
  const [year, month, dayOfMonth] = romeDay(purchasedAt).split("-");
  const leap = month === "02" && dayOfMonth === "29";
  return `${Number(year) + 1}-${month}-${leap ? "28" : dayOfMonth}`;
}
/** True once the pack's last valid day has passed on the given day. */
export function creditExpired(
  credit: Pick<LessonCredit, "expiresAt">,
  on: Date | string = new Date(),
) {
  return Boolean(credit.expiresAt && romeDay(on) > credit.expiresAt);
}
export function paidAmount(item: LessonCredit | LessonCharge) {
  return item.payments.reduce((total, p) => total + p.amount, 0);
}

/** Minutes or lessons of a pack, with the corrections made by the team. */
export const creditTotal = (
  credit: Pick<LessonCredit, "quantity" | "adjustments">,
) =>
  (credit.adjustments ?? []).reduce(
    (sum, a) => sum + a.amount,
    credit.quantity,
  );

export function remainingCredit(wallet: LessonWallet, credit: LessonCredit) {
  return wallet.lessons.reduce(
    (remaining, lesson) =>
      lesson.creditId === credit.id
        ? remaining - (credit.unit === "minutes" ? lesson.minutes : 1)
        : remaining,
    creditTotal(credit) - (credit.usedBefore ?? 0),
  );
}

export function canUseLessonCredit(
  wallet: LessonWallet,
  credit: LessonCredit,
  venue: LessonVenue,
  participants: number,
  minutes: number,
) {
  return (
    (!credit.venue || credit.venue === venue) &&
    (!credit.individual || participants === 1) &&
    remainingCredit(wallet, credit) >= (credit.unit === "minutes" ? minutes : 1)
  );
}

/** Packs that can cover a 1:1 lesson: valid ones first, then the oldest. */
export function usableCredits(
  wallet: LessonWallet | undefined,
  venue: LessonVenue,
  minutes: number,
  on: Date | string = new Date(),
) {
  if (!wallet) return [];
  return wallet.credits
    .filter((c) => canUseLessonCredit(wallet, c, venue, 1, minutes))
    .toSorted(
      (a, b) =>
        Number(creditExpired(a, on)) - Number(creditExpired(b, on)) ||
        a.purchasedAt.localeCompare(b.purchasedAt),
    );
}

export const walletCommand = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("credit"),
    studentId: identifier,
    credit: z.object({
      ...planFields,
      /** Defaults to one year after the purchase. */
      expiresAt: day.optional(),
      /** Day of the purchase; defaults to today. */
      purchasedOn: day.optional(),
      /** The whole price was already collected, on the day of the purchase. */
      paid: z.boolean().optional(),
      usedBefore: z.number().int().min(0).max(60_000).optional(),
    }),
  }),
  z.object({
    action: z.literal("expiry"),
    studentId: identifier,
    creditId: identifier,
    expiresAt: day,
  }),
  z.object({
    action: z.literal("payment"),
    studentId: identifier,
    category: z.enum(["credit", "lesson"]),
    targetId: identifier,
    amount: positiveCents,
  }),
  z.object({
    action: z.literal("review"),
    studentId: identifier,
    receiptId: identifier,
    decision: z.enum(["approve", "reject"]),
    /** Amount actually received; defaults to the declared one. */
    amount: positiveCents.optional(),
    reason: z.string().trim().max(500).optional(),
  }),
  z.object({
    action: z.literal("record"),
    studentId: identifier,
    /** Lesson already held and not on the calendar, individual or of group. */
    lesson: z.object({
      title: z.string().trim().min(1).max(100),
      startsAt: timestamp,
      minutes: z.number().int().min(15).max(240),
      venue: lessonVenue,
      /** People there, this student included. */
      participants: z.number().int().min(1).max(200),
    }),
    /** Agreed price per person; defaults to the list price. */
    manualPrice: cents.optional(),
    creditId: identifier.optional(),
  }),
  z.object({
    /** Corrects one lesson already counted, for this student only. */
    action: z.literal("lesson"),
    studentId: identifier,
    lessonId: identifier,
    change: z.discriminatedUnion("to", [
      z.object({ to: z.literal("removed") }),
      z.object({ to: z.literal("pack"), creditId: identifier }),
      z.object({ to: z.literal("price"), price: cents }),
    ]),
  }),
  z.object({
    /** Adds (+) or takes away (−) minutes or lessons of a pack. */
    action: z.literal("adjust"),
    studentId: identifier,
    creditId: identifier,
    amount: z
      .number()
      .int()
      .min(-60_000)
      .max(60_000)
      .refine((n) => n !== 0),
    reason: z.string().trim().min(1).max(300),
  }),
  z.object({
    action: z.literal("settle"),
    /** Replaces a settlement already saved, keeping what was collected. */
    correct: z.literal(true).optional(),
    lessonId: identifier,
    venue: lessonVenue,
    /**
     * Price per person. On lessons added by the team it replaces the list
     * price; on bookable periods it only fills the gaps of the list.
     */
    manualPrice: cents.optional(),
    roster: z
      .array(
        z.object({
          bookingId: identifier,
          present: z.boolean(),
          /** Pack covering the lesson: only when one student was present. */
          creditId: identifier.optional(),
        }),
      )
      .max(200),
  }),
]);
export type WalletCommand = z.infer<typeof walletCommand>;

type SettleCommand = Extract<WalletCommand, { action: "settle" }>;

/**
 * Corrects who was there or how a lesson is paid after it was counted: the old
 * charges go away (the pack gets its hour back) and what was already collected
 * becomes an advance, which pays the new charges.
 */
function correctSettlement(
  state: CrmState,
  command: SettleCommand,
  now: Date,
): CrmState {
  const { lessonId } = command;
  if (!state.lessons?.find((l) => l.id === lessonId)?.settlement)
    throw new Error("La lezione non ha ancora un consuntivo da correggere.");
  const enrolled = new Set(
    (state.bookings ?? [])
      .filter((b) => b.lessonId === lessonId && !b.cancelled)
      .map((b) => b.studentId),
  );
  const reopened: CrmState = {
    ...state,
    lessons: state.lessons.map((l) => {
      if (l.id !== lessonId) return l;
      const open = { ...l };
      delete open.settlement;
      return open;
    }),
    students: state.students.map((s) => {
      const charge = enrolled.has(s.id)
        ? s.lessonWallet?.lessons.find((l) => l.id === lessonId)
        : undefined;
      if (!charge || !s.lessonWallet) return s;
      return {
        ...s,
        lessonWallet: {
          ...s.lessonWallet,
          lessons: s.lessonWallet.lessons.filter((l) => l !== charge),
          advances: [
            ...(s.lessonWallet.advances ?? []),
            ...splitPayments(charge.payments, 0).released,
          ],
        },
      };
    }),
  };
  return settleLesson(reopened, command, now);
}

function settleLesson(
  state: CrmState,
  command: SettleCommand,
  now: Date,
): CrmState {
  const lesson = state.lessons?.find((item) => item.id === command.lessonId);
  if (!lesson || lesson.cancelled || lesson.settlement)
    throw new Error("La lezione non è disponibile per il consuntivo.");
  if (!lessonHasEnded(lesson, +now))
    throw new Error("Registra le presenze dopo la fine della lezione.");

  const bookings = (state.bookings ?? []).filter(
    (booking) => booking.lessonId === lesson.id && !booking.cancelled,
  );
  const roster = new Map(
    command.roster.map((entry) => [entry.bookingId, entry]),
  );
  if (
    roster.size !== command.roster.length ||
    roster.size !== bookings.length ||
    bookings.some((b) => !roster.has(b.id))
  )
    throw new Error("Gli iscritti sono cambiati. Riapri il consuntivo.");

  const present = bookings.filter((b) => roster.get(b.id)?.present);
  // One student present makes a lesson individual, whatever it was meant to
  // be; with more people a bookable period is always at list price.
  const individual = present.length === 1;
  const group = isGroupPeriod(lesson) && !individual;
  const creditId = command.roster.find((entry) => entry.creditId)?.creditId;
  if (creditId && (!individual || !roster.get(present[0]?.id ?? "")?.creditId))
    throw new Error(
      "Il pacchetto copre la lezione solo con un presente: con più persone si paga a parte.",
    );
  // Never bill on its own, by mistake, a lesson the student's pack covers.
  const solo = individual
    ? state.students.find((s) => s.id === present[0]?.studentId)
    : undefined;
  if (
    solo &&
    !creditId &&
    command.manualPrice === undefined &&
    lesson.billing?.from !== "price" &&
    usableCredits(
      solo.lessonWallet,
      command.venue,
      lesson.durationMinutes,
      lesson.startsAt,
    ).length
  )
    throw new Error(
      "Lo studente ha un pacchetto che copre questa lezione: chi gestisce i pagamenti sceglie se scalarla o farla pagare a parte.",
    );
  const listPrice = lessonPrice(
    command.venue,
    present.length,
    lesson.durationMinutes,
  );
  const tariff = group
    ? (listPrice ?? command.manualPrice)
    : (command.manualPrice ?? listPrice);
  if (present.length && !creditId && tariff === undefined)
    throw new Error(
      "Per questa durata o capienza inserisci la tariffa a persona.",
    );

  const byStudent = new Map(present.map((b) => [b.studentId, b]));
  if (
    present.some(
      (b) => !state.students.some((s) => s.id === b.studentId && !s.archived),
    )
  )
    throw new Error("Uno degli studenti selezionati non è disponibile.");
  if (byStudent.size !== present.length)
    throw new Error("Sono presenti prenotazioni duplicate.");
  const settlement: LessonSettlement = {
    closedAt: now.toISOString(),
    venue: command.venue,
    participants: present.length,
  };
  return {
    ...state,
    lessons: state.lessons?.map((l) =>
      l.id === lesson.id ? { ...l, settlement } : l,
    ),
    students: state.students.map((student) => {
      const booking = byStudent.get(student.id);
      if (!booking) return student;
      const wallet = student.lessonWallet ?? emptyWallet;
      const credit = creditId
        ? wallet.credits.find((c) => c.id === creditId)
        : undefined;
      if (
        creditId &&
        (!credit ||
          !canUseLessonCredit(
            wallet,
            credit,
            command.venue,
            present.length,
            lesson.durationMinutes,
          ))
      )
        throw new Error("Il pacchetto scelto non copre questa lezione.");
      const entry: LessonCharge = {
        id: lesson.id,
        title: lesson.title,
        startsAt: lesson.startsAt,
        minutes: lesson.durationMinutes,
        venue: command.venue,
        participants: present.length,
        ...(individual ? { individual: true } : {}),
        price: credit ? 0 : (tariff ?? 0),
        ...(credit
          ? {
              creditId: credit.id,
              allocatedPrice: creditShare(
                wallet,
                credit,
                lesson.durationMinutes,
              ),
            }
          : {}),
        payments: [],
      };
      return {
        ...student,
        lessonWallet: { ...wallet, lessons: [...wallet.lessons, entry] },
      };
    }),
  };
}

/** Share of a pack price used by one lesson, in cents, never billed twice. */
function creditShare(
  wallet: LessonWallet,
  credit: LessonCredit,
  minutes: number,
) {
  const total = Math.max(1, creditTotal(credit));
  const used = total - remainingCredit(wallet, credit);
  const portion = credit.unit === "minutes" ? minutes : 1;
  const allocated = (quantity: number) =>
    Math.round((credit.price * quantity) / total);
  // Hours changed along the way move the shares: never above the pack price.
  const left = wallet.lessons.reduce(
    (sum, l) =>
      l.creditId === credit.id ? sum - (l.allocatedPrice ?? 0) : sum,
    credit.price,
  );
  return Math.max(
    0,
    Math.min(left, allocated(used + portion) - allocated(used)),
  );
}

/** A lesson already held that is not on the calendar, added by hand. */
function recordLesson(
  state: CrmState,
  command: Extract<WalletCommand, { action: "record" }>,
  now: Date,
): CrmState {
  const student = state.students.find(
    (s) => s.id === command.studentId && !s.archived,
  );
  if (!student) throw new Error("Studente non disponibile.");
  const { lesson } = command;
  if (Date.parse(lesson.startsAt) > +now)
    throw new Error("Registra la lezione dopo averla svolta.");
  const wallet = student.lessonWallet ?? emptyWallet;
  const credit = wallet.credits.find((c) => c.id === command.creditId);
  if (
    command.creditId &&
    (!credit ||
      !canUseLessonCredit(
        wallet,
        credit,
        lesson.venue,
        lesson.participants,
        lesson.minutes,
      ))
  )
    throw new Error("Il credito scelto non copre questa lezione.");
  const tariff =
    command.manualPrice ??
    lessonPrice(lesson.venue, lesson.participants, lesson.minutes);
  if (!credit && tariff === undefined)
    throw new Error("Per questa durata o capienza inserisci il prezzo.");
  const entry: LessonCharge = {
    id: `manual-${crypto.randomUUID()}`,
    title: lesson.title,
    startsAt: lesson.startsAt,
    minutes: lesson.minutes,
    venue: lesson.venue,
    participants: lesson.participants,
    price: credit ? 0 : tariff!,
    ...(credit
      ? {
          creditId: credit.id,
          allocatedPrice: creditShare(wallet, credit, lesson.minutes),
        }
      : {}),
    payments: [],
  };
  return {
    ...state,
    students: state.students.map((s) =>
      s.id === student.id
        ? {
            ...s,
            lessonWallet: { ...wallet, lessons: [...wallet.lessons, entry] },
          }
        : s,
    ),
  };
}

/**
 * The team corrects one lesson of one student: it takes it away (the hour goes
 * back to the pack, the amount is no longer due), charges it to a pack or sets
 * another price. The other students of the same lesson do not change.
 */
function editLesson(
  state: CrmState,
  command: Extract<WalletCommand, { action: "lesson" }>,
  now: Date,
  actorName?: string,
): CrmState {
  const student = state.students.find((s) => s.id === command.studentId);
  const wallet = student?.lessonWallet;
  const lesson = wallet?.lessons.find((l) => l.id === command.lessonId);
  if (!wallet || !lesson)
    throw new Error("La lezione non è più nello storico. Aggiorna la pagina.");
  const { change } = command;
  // Money above the new price stays with the student as an advance.
  const { kept, released } = splitPayments(
    lesson.payments,
    change.to === "price" ? change.price : 0,
  );
  const advances = [...(wallet.advances ?? []), ...released];
  // What the wallet looks like without this lesson: its hour is free again.
  const free = {
    ...wallet,
    lessons: wallet.lessons.filter((l) => l !== lesson),
  };
  let next: LessonWallet;
  let lessons = state.lessons;
  if (change.to === "removed") {
    next = { ...free, advances };
    lessons = lessons?.map((l) =>
      l.id === lesson.id && l.settlement
        ? {
            ...l,
            settlement: {
              ...l.settlement,
              participants: Math.max(0, l.settlement.participants - 1),
            },
          }
        : l,
    );
  } else {
    const updated: LessonCharge = { ...lesson, payments: kept };
    delete updated.creditId;
    delete updated.allocatedPrice;
    if (change.to === "price") {
      updated.price = change.price;
    } else {
      // An explicit choice of the team: any lesson, also of group.
      const credit = wallet.credits.find((c) => c.id === change.creditId);
      const needed = credit?.unit === "lessons" ? 1 : lesson.minutes;
      if (!credit || remainingCredit(free, credit) < needed)
        throw new Error("Il pacchetto scelto non ha abbastanza ore residue.");
      updated.price = 0;
      updated.creditId = credit.id;
      updated.allocatedPrice = creditShare(free, credit, lesson.minutes);
    }
    next = {
      ...wallet,
      lessons: wallet.lessons.map((l) => (l === lesson ? updated : l)),
      advances,
    };
  }
  return {
    ...state,
    lessons,
    students: state.students.map((s) =>
      s === student
        ? {
            ...s,
            lessonWallet: next,
            ...(change.to === "removed"
              ? putAside(
                  s,
                  "lesson",
                  [{ ...lesson, payments: [] }],
                  now,
                  actorName,
                )
              : {}),
          }
        : s,
    ),
  };
}

/** Every command, then the advances pay whatever is open. */
export function applyWalletCommand(
  state: CrmState,
  command: WalletCommand,
  now = new Date(),
  actorName?: string,
): CrmState {
  const next = runWalletCommand(state, command, now, actorName);
  return {
    ...next,
    students: next.students.map((s) =>
      s.lessonWallet?.advances
        ? { ...s, lessonWallet: settleAdvances(s.lessonWallet) }
        : s,
    ),
  };
}

function runWalletCommand(
  state: CrmState,
  command: WalletCommand,
  now: Date,
  actorName?: string,
): CrmState {
  if (command.action === "settle")
    return command.correct
      ? correctSettlement(state, command, now)
      : settleLesson(state, command, now);
  if (command.action === "record") return recordLesson(state, command, now);
  if (command.action === "lesson")
    return editLesson(state, command, now, actorName);
  if (command.action === "review")
    return reviewReceipt(state, command, now, actorName);
  const student = state.students.find((s) => s.id === command.studentId);
  if (!student || (student.archived && command.action === "credit"))
    throw new Error("Studente non disponibile.");
  const wallet = student.lessonWallet ?? emptyWallet;
  let next: LessonWallet;
  if (command.action === "expiry") {
    if (!wallet.credits.some((c) => c.id === command.creditId))
      throw new Error("Pacchetto non trovato.");
    next = {
      ...wallet,
      credits: wallet.credits.map((c) =>
        c.id === command.creditId ? { ...c, expiresAt: command.expiresAt } : c,
      ),
    };
  } else if (command.action === "adjust") {
    const credit = wallet.credits.find((c) => c.id === command.creditId);
    if (!credit) throw new Error("Pacchetto non trovato.");
    if (remainingCredit(wallet, credit) + command.amount < 0)
      throw new Error("Non puoi togliere più ore di quelle rimaste.");
    const adjustment = {
      id: crypto.randomUUID(),
      amount: command.amount,
      reason: command.reason,
      at: now.toISOString(),
      ...(actorName ? { by: actorName } : {}),
    };
    next = {
      ...wallet,
      credits: wallet.credits.map((c) =>
        c === credit
          ? { ...c, adjustments: [...(c.adjustments ?? []), adjustment] }
          : c,
      ),
    };
  } else if (command.action === "credit") {
    const { purchasedOn, paid, usedBefore, ...fields } = command.credit;
    const today = romeDay(now);
    if (fields.expiresAt && fields.expiresAt < today)
      throw new Error("La scadenza non può essere nel passato.");
    if (purchasedOn && purchasedOn > today)
      throw new Error("La data di acquisto non può essere nel futuro.");
    if (usedBefore && usedBefore > fields.quantity)
      throw new Error("Le lezioni già usate superano quelle del pacchetto.");
    // Noon keeps the chosen day in Rome all year round.
    const purchasedAt =
      purchasedOn && purchasedOn !== today
        ? `${purchasedOn}T12:00:00.000Z`
        : now.toISOString();
    next = {
      ...wallet,
      credits: [
        ...wallet.credits,
        {
          ...fields,
          ...(usedBefore ? { usedBefore } : {}),
          // Packs cover individual lessons only; group lessons use the list price.
          kind: "package",
          individual: true,
          id: crypto.randomUUID(),
          purchasedAt,
          expiresAt: fields.expiresAt ?? defaultExpiry(purchasedAt),
          payments:
            paid && fields.price
              ? [{ amount: fields.price, date: purchasedAt }]
              : [],
        },
      ],
    };
  } else {
    const key = command.category === "credit" ? "credits" : "lessons";
    const item = wallet[key].find((entry) => entry.id === command.targetId);
    if (!item || command.amount > item.price - paidAmount(item))
      throw new Error(
        "L’importo supera il saldo residuo o la voce non esiste.",
      );
    const payment = { amount: command.amount, date: now.toISOString() };
    const add = <T extends LessonCredit | LessonCharge>(entry: T): T =>
      entry.id === item.id
        ? { ...entry, payments: [...entry.payments, payment] }
        : entry;
    next = {
      ...wallet,
      credits: key === "credits" ? wallet.credits.map(add) : wallet.credits,
      lessons: key === "lessons" ? wallet.lessons.map(add) : wallet.lessons,
    };
  }
  return {
    ...state,
    students: state.students.map((s) =>
      s.id === student.id ? { ...s, lessonWallet: next } : s,
    ),
  };
}

export function lessonHasEnded(lesson: Lesson, now: number) {
  return Date.parse(lesson.startsAt) + lesson.durationMinutes * 60_000 <= now;
}

/** Total still to pay across packs and lessons, in cents. */
export function outstandingAmount(wallet: LessonWallet) {
  return [...wallet.credits, ...wallet.lessons].reduce(
    (sum, item) => sum + Math.max(0, item.price - paidAmount(item)),
    0,
  );
}

type Payments = LessonCharge["payments"];
/** Keeps payments up to a limit; what exceeds becomes advances. */
function splitPayments(payments: Payments, limit: number) {
  const kept: Payments = [];
  const released: NonNullable<LessonWallet["advances"]> = [];
  let left = limit;
  for (const p of payments) {
    const keep = Math.min(left, p.amount);
    left -= keep;
    if (keep) kept.push({ ...p, amount: keep });
    if (p.amount > keep)
      released.push({
        ...p,
        id: crypto.randomUUID(),
        amount: p.amount - keep,
      });
  }
  return { kept, released };
}

/** Money received from a student and not used yet, in cents. */
export const advanceAmount = (wallet: LessonWallet) =>
  (wallet.advances ?? []).reduce((sum, a) => sum + a.amount, 0);

/**
 * Uses the advances to pay the open items, oldest first. An advance meant for
 * a pack only pays packs. What is left waits for the next item.
 */
export function settleAdvances(wallet: LessonWallet): LessonWallet {
  const advances = (wallet.advances ?? []).map((a) => ({ ...a }));
  const credits = wallet.credits.map((c) => ({ ...c }));
  const lessons = wallet.lessons.map((l) => ({ ...l }));
  const items = [
    ...credits.map((item) => ({ item, pack: true, when: item.purchasedAt })),
    ...lessons.map((item) => ({ item, pack: false, when: item.startsAt })),
  ].toSorted(
    (a, b) =>
      a.when.localeCompare(b.when) || a.item.id.localeCompare(b.item.id),
  );
  for (const { item, pack } of items)
    for (const advance of advances) {
      const share = Math.min(advance.amount, item.price - paidAmount(item));
      if (share <= 0 || (advance.for === "pack" && !pack)) continue;
      advance.amount -= share;
      item.payments = [
        ...item.payments,
        {
          amount: share,
          date: advance.date,
          ...(advance.receiptId ? { receiptId: advance.receiptId } : {}),
        },
      ];
    }
  const next: LessonWallet = {
    ...wallet,
    credits,
    lessons,
    advances: advances.filter((a) => a.amount > 0),
  };
  if (!next.advances!.length) delete next.advances;
  return next;
}

export const maxPendingReceipts = 20;
/** A student declares a payment made outside the CRM. */
export function submitReceipt(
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
  const wallet = student.lessonWallet ?? emptyWallet;
  if (input.paidOn > today)
    throw new Error("La data del pagamento non può essere nel futuro.");
  if (input.method !== "contanti" && !file)
    throw new Error("Allega la ricevuta o lo screenshot del pagamento.");
  const receipts = wallet.receipts ?? [];
  if (
    receipts.filter((r) => r.status === "pending").length >= maxPendingReceipts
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
      s.id === studentId
        ? { ...s, lessonWallet: { ...wallet, receipts: [...receipts, entry] } }
        : s,
    ),
  };
}

/** Staff approve (once) or reject a declared payment. */
function reviewReceipt(
  state: CrmState,
  command: Extract<WalletCommand, { action: "review" }>,
  now: Date,
  reviewer?: string,
): CrmState {
  const student = state.students.find((s) => s.id === command.studentId);
  const wallet = student?.lessonWallet;
  const receipt = wallet?.receipts?.find((r) => r.id === command.receiptId);
  if (!student || !wallet || !receipt)
    throw new Error("Il pagamento non esiste più. Aggiorna la pagina.");
  if (receipt.status !== "pending")
    throw new Error("Questo pagamento è già stato verificato.");
  const reviewed: Receipt =
    command.decision === "approve"
      ? {
          ...receipt,
          status: "approved",
          approvedAmount: command.amount ?? receipt.amount,
          reviewedAt: now.toISOString(),
          ...(reviewer ? { reviewedBy: reviewer } : {}),
        }
      : {
          ...receipt,
          status: "rejected",
          reviewedAt: now.toISOString(),
          ...(reviewer ? { reviewedBy: reviewer } : {}),
          ...(command.reason ? { rejectionReason: command.reason } : {}),
        };
  const paid: LessonWallet =
    command.decision === "approve"
      ? {
          ...wallet,
          advances: [
            ...(wallet.advances ?? []),
            {
              id: crypto.randomUUID(),
              amount: reviewed.approvedAmount!,
              date: now.toISOString(),
              receiptId: receipt.id,
              ...(receipt.what === "pack" ? { for: "pack" as const } : {}),
            },
          ],
        }
      : wallet;
  return {
    ...state,
    students: state.students.map((s) =>
      s.id === student.id
        ? {
            ...s,
            lessonWallet: {
              ...paid,
              receipts: (wallet.receipts ?? []).map((r) =>
                r.id === receipt.id ? reviewed : r,
              ),
            },
          }
        : s,
    ),
  };
}
