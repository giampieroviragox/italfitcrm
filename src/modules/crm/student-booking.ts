import type { CrmState } from "./model.ts";
import {
  availabilityLessons,
  withPublishedAvailability,
} from "./availability-lessons.ts";
import { bookingCutoffHours, bookingWindowClosed } from "./booking-window.ts";
import type { LessonBooking } from "./fitness-model.ts";
import { bookingOpensAt, openingRestriction } from "./lesson-openings.ts";
import { bookingRestriction } from "./tier-access.ts";
import { prepareTransition } from "./transition.ts";

export const bookingClosedMessage = `Le prenotazioni si chiudono ${bookingCutoffHours} ore prima della lezione.`;
export const cancelClosedMessage = `Puoi disdire fino a ${bookingCutoffHours} ore prima della lezione. Per imprevisti contatta il team.`;

export function prepareStudentBooking(
  state: CrmState,
  studentId: string,
  lessonId: string,
  cancelled: boolean,
  now = Date.now(),
  /** Places taken per lesson, when the state holds only this student's bookings. */
  occupancy?: Record<string, number>,
  /** Full lessons: join the waiting list instead of being refused. */
  waitlist = false,
): CrmState {
  const student = state.students.find(
    (item) => item.id === studentId && !item.archived,
  );
  if (!student) throw new Error("Studente non trovato.");
  const saved = state.lessons?.find((lesson) => lesson.id === lessonId);
  const lesson =
    saved ??
    (!cancelled
      ? availabilityLessons(state).find((item) => item.id === lessonId)
      : undefined);
  if (!lesson)
    throw new Error(
      "Questa fascia non è più disponibile. Aggiorna il calendario.",
    );
  if (lesson.settlement) throw new Error("La lezione è già conclusa.");
  const old = state.bookings?.find(
    (booking) =>
      booking.studentId === studentId && booking.lessonId === lessonId,
  );
  if (cancelled && !old) throw new Error("Prenotazione non trovata.");
  // Leaving the waiting list frees no place: always possible.
  const leaving = cancelled && old?.cancelled && old.waitingSince;
  const changing = cancelled ? old && !old.cancelled : !old || old.cancelled;
  if (changing && bookingWindowClosed(lesson.startsAt, now))
    throw new Error(cancelled ? cancelClosedMessage : bookingClosedMessage);
  if (changing && !cancelled) {
    const closed = openingRestriction(
      bookingOpensAt(state, lesson, student),
      now,
    );
    if (closed) throw new Error(closed);
  }
  const taken =
    occupancy?.[lessonId] ??
    (state.bookings ?? []).filter(
      (b) => b.lessonId === lessonId && !b.cancelled,
    ).length;
  const full =
    changing &&
    !cancelled &&
    taken >= withPublishedAvailability(state, lesson).capacity;
  if (full && !waitlist) throw new Error("La lezione è al completo.");
  if (full) {
    // The same rules as a booking: it becomes one by itself.
    const restriction = lesson.cancelled
      ? "La lezione è annullata."
      : bookingRestriction(state, studentId, lessonId);
    if (restriction) throw new Error(restriction);
    if (old?.waitingSince) throw new Error("Sei già in lista d’attesa.");
  }
  if (cancelled && !changing && !leaving) return state;
  const booking: LessonBooking = {
    id: old?.id ?? crypto.randomUUID(),
    studentId,
    lessonId,
    cancelled: cancelled || full === true,
    createdAt: old?.createdAt ?? new Date(now).toISOString(),
    ...(full ? { waitingSince: new Date(now).toISOString() } : {}),
  };
  return prepareTransition(
    state,
    {
      ...state,
      lessons: saved ? state.lessons : [...(state.lessons ?? []), lesson],
      bookings: old
        ? (state.bookings ?? []).map((item) =>
            item.id === old.id ? booking : item,
          )
        : [...(state.bookings ?? []), booking],
    },
    { id: student.id, name: `${student.firstName} ${student.lastName}` },
  );
}
