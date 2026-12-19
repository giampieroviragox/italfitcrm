import { withPublishedAvailability } from "./availability-lessons.ts";
import { bookingWindowClosed } from "./booking-window.ts";
import type { Lesson, LessonBooking } from "./fitness-model.ts";
import type { CrmState, CrmStudent } from "./model.ts";
import { prepareTransition } from "./transition.ts";

/**
 * Waiting list of a full lesson. Who waits has a booking that is not active
 * (`cancelled`) with `waitingSince`: it takes no place, so capacity, charges
 * and the calendar never count it.
 */
export const waitingFor = (
  state: Pick<CrmState, "bookings">,
  lessonId: string,
) =>
  (state.bookings ?? [])
    .filter((b) => b.lessonId === lessonId && b.cancelled && b.waitingSince)
    .toSorted((a, b) => a.waitingSince!.localeCompare(b.waitingSince!));

export interface Promotion {
  booking: LessonBooking;
  waitingSince: string;
  lesson: Lesson;
  student: CrmStudent;
}

/**
 * Gives every free place to the first one waiting who can still take it
 * (tier, monthly limit, no other lesson at that time). Not in the last twelve
 * hours: they could no longer cancel, and they would pay for the lesson.
 */
export function promoteWaiting(
  state: CrmState,
  now = Date.now(),
): { state: CrmState; promoted: Promotion[] } {
  let next = state;
  const promoted: Promotion[] = [];
  const lessons = new Set(
    (state.bookings ?? []).flatMap((b) =>
      b.cancelled && b.waitingSince ? [b.lessonId] : [],
    ),
  );
  for (const id of lessons) {
    const saved = state.lessons?.find((l) => l.id === id);
    if (
      !saved ||
      saved.cancelled ||
      saved.settlement ||
      bookingWindowClosed(saved.startsAt, now)
    )
      continue;
    const lesson = withPublishedAvailability(state, saved);
    for (const waiting of waitingFor(state, id)) {
      const taken = (next.bookings ?? []).filter(
        (b) => b.lessonId === id && !b.cancelled,
      ).length;
      if (taken >= lesson.capacity) break;
      const student = state.students.find((s) => s.id === waiting.studentId);
      if (!student || student.archived || student.accessDisabled) continue;
      const booking: LessonBooking = { ...waiting, cancelled: false };
      delete booking.waitingSince;
      try {
        next = prepareTransition(
          next,
          {
            ...next,
            bookings: next.bookings?.map((b) =>
              b.id === waiting.id ? booking : b,
            ),
          },
          { id: "lista-attesa", name: "Lista d’attesa" },
        );
      } catch {
        // Not allowed any more: the place goes to the next one.
        continue;
      }
      promoted.push({
        booking,
        waitingSince: waiting.waitingSince!,
        lesson,
        student,
      });
    }
  }
  return { state: next, promoted };
}

/** The team takes someone off the list. */
export const leaveWaitlist = (
  state: CrmState,
  bookingId: string,
): CrmState => ({
  ...state,
  bookings: state.bookings?.map((b) => {
    if (b.id !== bookingId || !b.waitingSince) return b;
    const next = { ...b };
    delete next.waitingSince;
    return next;
  }),
});
