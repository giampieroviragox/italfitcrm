import type { CrmState } from "./model.ts";
import type { Lesson } from "./fitness-model.ts";
import {
  availabilityLessons,
  publishedAvailability,
} from "./availability-lessons.ts";
import { bookingRestriction } from "./tier-access.ts";
import type { LessonVenue } from "./lesson-wallet.ts";
import {
  studentMatchesTrainingVenue,
  trainingVenues,
} from "./training-venues.ts";

export function staffBookingVenueRestriction(
  state: CrmState,
  lesson: Lesson,
  studentId: string,
) {
  const venue = publishedAvailability(state, lesson)?.venue;
  const student = state.students.find((item) => item.id === studentId);
  return venue && student && !studentMatchesTrainingVenue(student, venue)
    ? `Lo studente deve avere ${trainingVenues[venue]} come sede principale.`
    : "";
}

/**
 * A team member enrols or removes a student. A bookable period that nobody
 * has booked yet becomes a saved lesson with its first reservation, exactly
 * as when a student books it. The caller saves the result: the server checks
 * capacity, overlaps and the tier rules.
 */
export function staffBooking(
  state: CrmState,
  lessonId: string,
  studentId: string,
  cancelled: boolean,
  now = Date.now(),
): CrmState {
  const saved = state.lessons?.find((lesson) => lesson.id === lessonId);
  const lesson =
    saved ??
    (!cancelled
      ? availabilityLessons(state, now).find((item) => item.id === lessonId)
      : undefined);
  if (!lesson)
    throw new Error(
      "Questa fascia non è più disponibile. Aggiorna il calendario.",
    );
  const old = state.bookings?.find(
    (booking) =>
      booking.lessonId === lessonId && booking.studentId === studentId,
  );
  if (!cancelled && (!old || old.cancelled)) {
    const restriction = staffBookingVenueRestriction(state, lesson, studentId);
    if (restriction) throw new Error(restriction);
  }
  const booking = {
    id: old?.id ?? crypto.randomUUID(),
    lessonId,
    studentId,
    createdAt: old?.createdAt ?? new Date(now).toISOString(),
    cancelled,
  };
  return {
    ...state,
    lessons: saved ? state.lessons : [...(state.lessons ?? []), lesson],
    bookings: old
      ? (state.bookings ?? []).map((item) =>
          item.id === old.id ? booking : item,
        )
      : [...(state.bookings ?? []), booking],
  };
}

/** Students who can be enrolled: active, with lessons in their tier and within the monthly limit. */
export function bookableStudents(
  state: CrmState,
  lesson: Lesson,
  alreadyEnrolled: readonly string[] = [],
  venue: LessonVenue | undefined = publishedAvailability(state, lesson)?.venue,
) {
  const known = state.lessons?.some((item) => item.id === lesson.id);
  const withLesson = known
    ? state
    : { ...state, lessons: [...(state.lessons ?? []), lesson] };
  return state.students.filter(
    (student) =>
      !student.archived &&
      !alreadyEnrolled.includes(student.id) &&
      (!venue || studentMatchesTrainingVenue(student, venue)) &&
      !bookingRestriction(withLesson, student.id, lesson.id),
  );
}

/** «Lezione / Milano / Rossi, Bianchi»: the default title of a lesson. */
export function lessonTitle(location: string, surnames: string[]) {
  return ["Lezione", location.trim(), surnames.join(", ")]
    .filter(Boolean)
    .join(" / ");
}
