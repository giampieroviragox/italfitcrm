import { lessonWallet, type LessonWallet } from "./lesson-wallet.ts";
import {
  bodyMeasurements,
  testResults as testResultList,
  type BodyMeasurement,
  type TestResult,
} from "./progress-records.ts";
import {
  closedAssignments,
  studentSubscription,
  studentSubscriptionView,
  type StudentSubscription,
} from "./guided-subscriptions.ts";
import { intake as intakeSchema, type Intake } from "./intake.ts";
import {
  publicStudentCoach,
  isStudentCoach,
  type StudentCoach,
} from "./student-coach.ts";
import { isWorkoutEntries } from "./workout-entry-schema.ts";
import {
  availabilityIsPublished,
  availabilityLessons,
  withPublishedAvailability,
} from "./availability-lessons.ts";
import {
  bookedCharges,
  expectedCharge,
  type ExpectedCharge,
} from "./lesson-accrual.ts";
import { bookingWindowClosed } from "./booking-window.ts";
import { bookingOpensAt } from "./lesson-openings.ts";
import { priceListOf } from "./price-list.ts";
import type { PlanAssignment, Lesson } from "./fitness-model.ts";
import { validDate, type CrmState, type TierAccess } from "./model.ts";
import {
  bookingClosedMessage,
  cancelClosedMessage,
} from "./student-booking.ts";
import { isFitnessData, todayRome } from "./fitness-logic.ts";
import { activePlans } from "./plan-cycles.ts";
import { maxRecords, type MaxRecord } from "./workout-log.ts";
import {
  cycleFeedbacks,
  races as raceList,
  type CycleFeedback,
  type Race,
} from "./cycle-feedback.ts";
import {
  coachingOutstanding,
  currentSubscription,
  onlineReceipts as onlineReceiptList,
  packagePlace,
  renewedUntil,
} from "./online-coaching.ts";
import {
  studentAccess,
  bookingRestriction,
  isTierAccess,
} from "./tier-access.ts";
import { isStudentPhoto } from "./student-photo.ts";
import { birthDatePropertyId, hasBirthDate } from "./student-age.ts";
export interface StudentPortalData {
  student: {
    id: string;
    firstName: string;
    lastName: string;
    status: string;
    /** Own email, shown read-only on the profile. */
    email?: string;
    /** Own birth date ("" when not set); absent when the CRM has no such field. */
    birthDate?: string;
    photo?: import("../../types/domain.ts").StudentPhoto;
  };
  services: TierAccess;
  coach?: StudentCoach;
  workoutEntries?: import("./fitness-model.ts").WorkoutEntry[];
  maxes?: MaxRecord[];
  measurements?: BodyMeasurement[];
  testResults?: TestResult[];
  cycleFeedback?: CycleFeedback[];
  races?: Race[];
  /** Initial questionnaire, draft or sent. */
  intake?: Intake;
  assignments: PlanAssignment[];
  /** Position of each personal plan in its package, by assignment id. */
  packagePlaces?: Record<string, { number: number; total: number }>;
  lessonWallet?: LessonWallet;
  coaching?: StudentCoaching;
  /** Guided program paid through Stripe. */
  guidedSubscription?: StudentSubscription;
  /** Still to pay for online coaching and the receipts sent for it. */
  coachingOutstanding?: number;
  onlineReceipts?: import("./lesson-wallet.ts").Receipt[];
  lessons: (Lesson & {
    enrolled: boolean;
    occupied: number;
    restriction: string;
    /** What the lesson costs: part of the pack or an extra amount. */
    charge?: ExpectedCharge;
    /** The student's turn to book; null while the week is not open. */
    opensAt?: string | null;
    /** On the waiting list of this full lesson. */
    waiting?: true;
    /** Why an existing booking can no longer be cancelled. */
    cancelRestriction?: string;
  })[];
}
/** The student's current online coaching subscription, without staff-only data. */
export interface StudentCoaching {
  durationMonths: number;
  startsOn: string;
  endsOn: string;
  coachName: string;
  /** The package is already renewed until this day. */
  renewedUntil?: string;
}
function isStudentCoaching(value: unknown): value is StudentCoaching {
  if (!value || typeof value !== "object") return false;
  const v = value as Record<string, unknown>;
  return (
    [3, 6, 12].includes(Number(v.durationMonths)) &&
    typeof v.startsOn === "string" &&
    validDate(v.startsOn) &&
    typeof v.endsOn === "string" &&
    validDate(v.endsOn) &&
    typeof v.coachName === "string"
  );
}
export function parseStudentPortalData(value: unknown): StudentPortalData {
  if (
    !value ||
    typeof value !== "object" ||
    !("student" in value) ||
    !value.student ||
    typeof value.student !== "object" ||
    !["id", "firstName", "lastName", "status"].every(
      (key) =>
        typeof (value.student as Record<string, unknown>)[key] === "string",
    ) ||
    ((value.student as Record<string, unknown>).photo !== undefined &&
      !isStudentPhoto(
        (value.student as Record<string, unknown>).photo,
        (value.student as Record<string, unknown>).id,
      )) ||
    !("assignments" in value) ||
    !Array.isArray(value.assignments) ||
    !("services" in value) ||
    !isTierAccess(value.services) ||
    !("lessons" in value) ||
    !Array.isArray(value.lessons) ||
    !isFitnessData(value as Record<string, unknown>) ||
    ("coach" in value &&
      value.coach !== undefined &&
      !isStudentCoach(value.coach)) ||
    ("lessonWallet" in value &&
      value.lessonWallet !== undefined &&
      !lessonWallet.safeParse(value.lessonWallet).success) ||
    ("workoutEntries" in value && !isWorkoutEntries(value.workoutEntries)) ||
    ("cycleFeedback" in value &&
      value.cycleFeedback !== undefined &&
      !cycleFeedbacks.safeParse(value.cycleFeedback).success) ||
    ("races" in value &&
      value.races !== undefined &&
      !raceList.safeParse(value.races).success) ||
    ("intake" in value &&
      value.intake !== undefined &&
      !intakeSchema.safeParse(value.intake).success) ||
    ("maxes" in value &&
      value.maxes !== undefined &&
      !maxRecords.safeParse(value.maxes).success) ||
    ("measurements" in value &&
      value.measurements !== undefined &&
      !bodyMeasurements.safeParse(value.measurements).success) ||
    ("testResults" in value &&
      value.testResults !== undefined &&
      !testResultList.safeParse(value.testResults).success) ||
    ("onlineReceipts" in value &&
      value.onlineReceipts !== undefined &&
      !onlineReceiptList.safeParse(value.onlineReceipts).success) ||
    ("coachingOutstanding" in value &&
      value.coachingOutstanding !== undefined &&
      !(
        Number.isInteger(value.coachingOutstanding) &&
        Number(value.coachingOutstanding) >= 0
      )) ||
    ("guidedSubscription" in value &&
      value.guidedSubscription !== undefined &&
      !studentSubscription.safeParse(value.guidedSubscription).success) ||
    ("coaching" in value &&
      value.coaching !== undefined &&
      !isStudentCoaching(value.coaching)) ||
    !value.lessons.every(
      (lesson) =>
        typeof lesson.enrolled === "boolean" &&
        typeof lesson.restriction === "string" &&
        Number.isInteger(lesson.occupied) &&
        lesson.occupied >= 0 &&
        Number.isFinite(Date.parse(lesson.startsAt)),
    )
  )
    throw new Error(
      "Dati dell’area studente non validi. Riprova l’aggiornamento.",
    );
  return value as StudentPortalData;
}
export function studentProjection(
  state: CrmState,
  id: string,
  /** Places taken per lesson, when the state holds only this student's bookings. */
  occupancy?: Record<string, number>,
): StudentPortalData {
  const student = state.students.find((s) => s.id === id && !s.archived);
  if (!student) throw new Error("Studente non disponibile.");
  const services = studentAccess(state, student);
  const projectedState = {
    ...state,
    lessons: [
      ...(state.lessons ?? []).map((lesson) =>
        withPublishedAvailability(state, lesson),
      ),
      ...(services.lessons ? availabilityLessons(state) : []),
    ],
  };
  const own = (state.bookings ?? []).filter(
    (booking) => booking.studentId === id,
  );
  // Guided blocks not paid never leave the server.
  const closed = closedAssignments(student, state.assignments);
  const assignments = services.plans
    ? activePlans(state.assignments)
        .filter((a) => a.studentId === id && !closed.has(a.id))
        .map((a) => {
          const visible = { ...a };
          delete visible.coachId;
          return visible;
        })
    : [];
  const archived = new Set([
    ...closed,
    ...(state.assignments ?? []).filter((a) => a.archivedAt).map((a) => a.id),
  ]);
  const booked = bookedCharges(
    { ...state, lessons: projectedState.lessons },
    student,
    occupancy,
  );
  const coach = publicStudentCoach(state.admins);
  const packagePlaces = Object.fromEntries(
    assignments.flatMap((a) => {
      const place = packagePlace(
        a,
        state.assignments ?? [],
        student.onlineSubscriptions,
      );
      return place
        ? [[a.id, { number: place.number, total: place.total }]]
        : [];
    }),
  );
  const subscription = currentSubscription(
    student.onlineSubscriptions,
    todayRome(),
  );
  const guidedSubscription = studentSubscriptionView(
    student,
    state.assignments,
  );
  return {
    services,
    ...(guidedSubscription ? { guidedSubscription } : {}),
    lessonWallet: student.lessonWallet,
    coachingOutstanding: coachingOutstanding(student),
    onlineReceipts: student.onlineReceipts ?? [],
    ...(subscription
      ? {
          coaching: {
            durationMonths: subscription.durationMonths,
            startsOn: subscription.startsOn,
            endsOn: subscription.endsOn,
            coachName: coach.name,
            ...(renewedUntil(student.onlineSubscriptions, subscription)
              ? {
                  renewedUntil: renewedUntil(
                    student.onlineSubscriptions,
                    subscription,
                  ),
                }
              : {}),
          },
        }
      : {}),
    coach,
    // Workouts of an archived or unpaid plan come back with the plan.
    workoutEntries: services.plans
      ? (student.workoutEntries ?? []).filter(
          (e) => !archived.has(e.assignmentId),
        )
      : [],
    maxes: services.plans ? (student.maxes ?? []) : [],
    measurements: student.measurements ?? [],
    testResults: student.testResults ?? [],
    cycleFeedback: services.plans ? (student.cycleFeedback ?? []) : [],
    races: student.races ?? [],
    ...(student.intake ? { intake: student.intake } : {}),
    student: {
      id: student.id,
      firstName: student.firstName,
      lastName: student.lastName,
      status: student.status,
      email: student.email,
      ...(hasBirthDate(state.properties)
        ? {
            birthDate: String(student.properties?.[birthDatePropertyId] ?? ""),
          }
        : {}),
      ...(student.photo ? { photo: student.photo } : {}),
    },
    assignments,
    ...(Object.keys(packagePlaces).length ? { packagePlaces } : {}),
    lessons: (projectedState.lessons ?? [])
      .filter(
        (l) =>
          (services.lessons &&
            !l.cancelled &&
            availabilityIsPublished(state, l)) ||
          own.some((b) => b.lessonId === l.id),
      )
      .map((l) => {
        const enrolled = (state.bookings ?? []).some(
          (b) => b.lessonId === l.id && b.studentId === id && !b.cancelled,
        );
        const closed = bookingWindowClosed(l.startsAt);
        const occupied = occupancy
          ? (occupancy[l.id] ?? 0)
          : (state.bookings ?? []).filter(
              (b) => b.lessonId === l.id && !b.cancelled,
            ).length;
        // A price agreed with others stays private: only who is enrolled
        // sees what the team's own lessons cost.
        const charge =
          booked.charges.get(l.id) ??
          (l.availability && !l.settlement && !enrolled
            ? expectedCharge(
                priceListOf(state, l.startsAt),
                l,
                booked.wallet,
                Math.min(l.capacity, occupied + 1),
              )
            : undefined);
        const visible = { ...l };
        delete visible.billing;
        const opensAt = enrolled
          ? undefined
          : bookingOpensAt(state, l, student);
        const waiting = own.some(
          (b) => b.lessonId === l.id && b.cancelled && b.waitingSince,
        );
        return {
          ...visible,
          ...(charge ? { charge } : {}),
          restriction:
            bookingRestriction(
              state.lessons?.some((item) => item.id === l.id)
                ? state
                : { ...state, lessons: [...(state.lessons ?? []), l] },
              id,
              l.id,
            ) || (closed && !enrolled ? bookingClosedMessage : ""),
          ...(closed && enrolled
            ? { cancelRestriction: cancelClosedMessage }
            : {}),
          ...(opensAt === undefined ? {} : { opensAt }),
          ...(waiting ? { waiting } : {}),
          enrolled,
          occupied,
        };
      }),
  };
}
