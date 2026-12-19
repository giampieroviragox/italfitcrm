import type { CrmState, CrmStudent } from "./model.ts";
import type { Lesson } from "./fitness-model.ts";
import { lessonPrice, priceListOf, type PriceList } from "./price-list.ts";
import { withPublishedAvailability } from "./availability-lessons.ts";
import {
  applyWalletCommand,
  emptyWallet,
  isGroupPeriod,
  lessonHasEnded,
  usableCredits,
  venueOfLocation,
  type LessonWallet,
} from "./lesson-wallet.ts";

/**
 * What a lesson will cost a student: part of a pack (individual lessons) or an
 * extra amount. The price is missing when the list does not cover the lesson.
 */
export type ExpectedCharge =
  | {
      from: "pack";
      creditId: string;
      unit: "minutes" | "lessons";
      /** Minutes or lessons taken from the pack. */
      quantity: number;
    }
  | { from: "price"; price?: number; group: boolean };

/**
 * The one rule for every lesson. A group lesson never touches a pack, which
 * pays for individual lessons and is worth more: it is an extra, at the list
 * price. With one student only, once it is over, it counts as individual.
 * An individual lesson uses the pack while there is enough left, unless
 * the team chose to have it paid on its own.
 */
export function expectedCharge(
  list: PriceList,
  lesson: Lesson,
  wallet: LessonWallet | undefined,
  people: number,
  /** The lesson is over: nobody else can join, one person is individual. */
  over = false,
): ExpectedCharge {
  const venue = venueOfLocation(lesson.location);
  const group = people > 1 || (isGroupPeriod(lesson) && !over);
  const billing = isGroupPeriod(lesson) ? undefined : lesson.billing;
  if (!group && venue && billing?.from !== "price") {
    const credit = usableCredits(wallet, venue, lesson.durationMinutes)[0];
    if (credit)
      return {
        from: "pack",
        creditId: credit.id,
        unit: credit.unit,
        quantity: credit.unit === "minutes" ? lesson.durationMinutes : 1,
      };
  }
  const price =
    (billing?.from === "price" ? billing.price : undefined) ??
    (venue &&
      lessonPrice(list, venue, Math.max(1, people), lesson.durationMinutes));
  return { from: "price", group, ...(price === undefined ? {} : { price }) };
}

/** The wallet as it will be once a lesson has used its pack. */
const withUse = (
  wallet: LessonWallet | undefined,
  lesson: Lesson,
  charge: ExpectedCharge,
): LessonWallet | undefined =>
  wallet && charge.from === "pack"
    ? {
        ...wallet,
        lessons: [
          ...wallet.lessons,
          {
            id: lesson.id,
            title: lesson.title,
            startsAt: lesson.startsAt,
            minutes: lesson.durationMinutes,
            price: 0,
            creditId: charge.creditId,
            venue: venueOfLocation(lesson.location) ?? "milano",
            participants: 1,
            payments: [],
          },
        ],
      }
    : wallet;

/**
 * Charges of the lessons a student has booked and that are not counted yet,
 * in order of date: two bookings never rely on the same hour of a pack. The
 * wallet returned is what stays free for further lessons.
 */
export function bookedCharges(
  state: Pick<CrmState, "lessons" | "bookings" | "admins" | "tiers">,
  student: Pick<CrmStudent, "id" | "lessonWallet">,
  /** Places taken per lesson, when the state holds only this student's bookings. */
  occupancy?: Record<string, number>,
  now = Date.now(),
) {
  const mine = new Set(
    (state.bookings ?? [])
      .filter((b) => b.studentId === student.id && !b.cancelled)
      .map((b) => b.lessonId),
  );
  const charges = new Map<string, ExpectedCharge>();
  let wallet = student.lessonWallet;
  for (const saved of (state.lessons ?? [])
    .filter((l) => mine.has(l.id) && !l.cancelled && !l.settlement)
    .toSorted((a, b) => a.startsAt.localeCompare(b.startsAt))) {
    const lesson = withPublishedAvailability(state as CrmState, saved);
    const people =
      occupancy?.[lesson.id] ??
      (state.bookings ?? []).filter(
        (b) => b.lessonId === lesson.id && !b.cancelled,
      ).length;
    const charge = expectedCharge(
      priceListOf(state, lesson.startsAt),
      lesson,
      wallet,
      Math.max(1, people),
      lessonHasEnded(lesson, now),
    );
    charges.set(lesson.id, charge);
    wallet = withUse(wallet, lesson, charge);
  }
  return { charges, wallet };
}

/** Minutes and lessons of the packs already taken by bookings. */
export function bookedFromPacks(charges: Iterable<ExpectedCharge>) {
  const total = { minutes: 0, lessons: 0 };
  for (const charge of charges)
    if (charge.from === "pack") total[charge.unit] += charge.quantity;
  return total;
}

/** Lessons older than this are left to the team: they are not counted alone. */
const countWithinDays = 30;

/** Lessons that are over, with someone enrolled and still not counted. */
export function lessonsToCount(state: CrmState, now = Date.now()) {
  const booked = new Set(
    (state.bookings ?? []).filter((b) => !b.cancelled).map((b) => b.lessonId),
  );
  return (state.lessons ?? [])
    .filter(
      (l) =>
        !l.cancelled &&
        !l.settlement &&
        booked.has(l.id) &&
        lessonHasEnded(l, now) &&
        Date.parse(l.startsAt) > now - countWithinDays * 86_400_000,
    )
    .toSorted((a, b) => a.startsAt.localeCompare(b.startsAt))
    .map((l) => withPublishedAvailability(state, l));
}

/**
 * Counts the lessons that are over: everyone still enrolled was there (students
 * can cancel up to 12 hours before, the team at any time). Each lesson takes an
 * hour from the pack or becomes an amount to pay. A lesson without a venue or
 * a price is skipped and stays with the team.
 */
export function countFinishedLessons(
  state: CrmState,
  now = new Date(),
): { state: CrmState; counted: string[]; skipped: string[] } {
  let next = state;
  const counted: string[] = [],
    skipped: string[] = [];
  for (const lesson of lessonsToCount(state, +now)) {
    const venue = venueOfLocation(lesson.location);
    const bookings = (next.bookings ?? []).filter(
      (b) => b.lessonId === lesson.id && !b.cancelled,
    );
    const only = next.students.find((s) => s.id === bookings[0]?.studentId);
    const charge = expectedCharge(
      priceListOf(state, lesson.startsAt),
      lesson,
      only?.lessonWallet ?? emptyWallet,
      bookings.length,
      true,
    );
    if (!venue || (charge.from === "price" && charge.price === undefined)) {
      skipped.push(lesson.id);
      continue;
    }
    try {
      next = applyWalletCommand(
        next,
        {
          action: "settle",
          lessonId: lesson.id,
          venue,
          ...(charge.from === "price" ? { manualPrice: charge.price } : {}),
          roster: bookings.map((b) => ({
            bookingId: b.id,
            present: true,
            ...(charge.from === "pack" ? { creditId: charge.creditId } : {}),
          })),
        },
        now,
      );
      next = {
        ...next,
        lessons: next.lessons?.map((l) =>
          l.id === lesson.id && l.settlement
            ? { ...l, settlement: { ...l.settlement, auto: true } }
            : l,
        ),
      };
      counted.push(lesson.id);
    } catch {
      skipped.push(lesson.id);
    }
  }
  return { state: next, counted, skipped };
}
