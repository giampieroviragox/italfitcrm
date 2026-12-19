import { z } from "zod";
import { availabilityDurationMinutes } from "./availability.ts";
import { publishedAvailability } from "./availability-lessons.ts";
import { addDays, romeLocal, romeToIso, weekStart } from "./fitness-logic.ts";
import type { Lesson } from "./fitness-model.ts";
import type { LessonVenue } from "./lesson-wallet.ts";
import { validDate, type CrmState, type CrmStudent } from "./model.ts";
import { studentAccessEnabled } from "./student-access.ts";
import { bookingCutoffHours } from "./booking-window.ts";
import { studentAccess } from "./tier-access.ts";
import {
  studentMatchesTrainingVenue,
  trainingVenues,
} from "./training-venues.ts";

/**
 * Weekly opening of the group lessons (decided by the user on 19/12/2026).
 * The bookable periods of a week open on the Sunday before: students with
 * priority 1 first, then 2, 3 and 4 every fifteen minutes, everybody after an
 * hour. Each venue opens on its own, once its periods are published.
 */
export const bookingPriorities = [1, 2, 3, 4] as const;
export type BookingPriority = (typeof bookingPriorities)[number];
export const isBookingPriority = (value: unknown): value is BookingPriority =>
  (bookingPriorities as readonly unknown[]).includes(value);
const minute = 60_000;
/** Minutes after the opening at which a student can book. */
export const openingDelay = (priority: BookingPriority | undefined) =>
  priority ? (priority - 1) * 15 : 60;

const venue = z.enum(["milano", "monza"]);
const week = z
  .string()
  .refine((d) => validDate(d) && weekStart(d) === d, "Settimana non valida.");
const opening = z.object({
  /** Monday of the week. */
  week,
  venue,
  opensAt: z.iso.datetime({ offset: true }),
  /** Students who receive the email. */
  recipients: z.number().int().min(0),
});
export type LessonOpening = z.infer<typeof opening>;
/** From 10:00, so that Monday's lessons can still be booked 12 hours before. */
export const openingTimes = Array.from(
  { length: 12 },
  (_, i) => `${String(i + 10).padStart(2, "0")}:00`,
);
const time = z.string().refine((t) => openingTimes.includes(t));
export const lessonOpenings = z.object({
  enabled: z.boolean(),
  /** Sunday, Rome. */
  time,
  openings: z.array(opening).max(200),
});
export type LessonOpenings = z.infer<typeof lessonOpenings>;
const off: LessonOpenings = { enabled: false, time: "18:00", openings: [] };

export const lessonOpeningsOf = (state: Pick<CrmState, "tiers">) =>
  state.tiers.find((t) => t.lessonOpenings)?.lessonOpenings ?? off;
/** Kept on the tier of the lessons, like the price list. */
function withOpenings(state: CrmState, next: LessonOpenings): CrmState {
  const holder =
    state.tiers.find((t) => t.lessonOpenings) ??
    state.tiers.find((t) => !t.archived && t.entitlements?.lessons) ??
    state.tiers[0];
  if (!holder) throw new Error("Nessun tier con le lezioni in sede.");
  return {
    ...state,
    tiers: state.tiers.map((t) =>
      t === holder ? { ...t, lessonOpenings: next } : t,
    ),
  };
}

const dayOf = (when: Date) => romeLocal(when.toISOString()).slice(0, 10);
export const weekOf = (iso: string) => weekStart(romeLocal(iso).slice(0, 10));
const findOpening = (settings: LessonOpenings, week: string, v: LessonVenue) =>
  settings.openings.find((o) => o.week === week && o.venue === v);

/**
 * When a student can book a period: undefined when there is nothing to wait
 * for, null when its week is not open yet, otherwise the moment of their turn.
 */
export function bookingOpensAt(
  state: CrmState,
  lesson: Lesson,
  student: Pick<CrmStudent, "bookingPriority">,
): string | null | undefined {
  const settings = lessonOpeningsOf(state);
  const v = publishedAvailability(state, lesson)?.venue;
  if (!settings.enabled || !v) return undefined;
  const opened = findOpening(settings, weekOf(lesson.startsAt), v);
  return opened
    ? new Date(
        Date.parse(opened.opensAt) +
          openingDelay(student.bookingPriority) * minute,
      ).toISOString()
    : null;
}
export const notOpenMessage =
  "Le iscrizioni di questa settimana non sono ancora aperte: ti arriverà un’email.";
const clock = (iso: string) => romeLocal(iso).slice(11);
/** Why a student cannot book yet, or "". */
export function openingRestriction(
  opensAt: string | null | undefined,
  now = Date.now(),
) {
  if (opensAt === undefined) return "";
  if (opensAt === null) return notOpenMessage;
  return Date.parse(opensAt) > now
    ? `Per te le iscrizioni aprono alle ${clock(opensAt)}.`
    : "";
}

export interface WeekSlot {
  startsAt: string;
  durationMinutes: number;
}
/** Published periods of a week and venue that can still be booked. */
export function weekSlots(
  state: CrmState,
  week: string,
  v: LessonVenue,
  now = Date.now(),
): WeekSlot[] {
  return state.admins
    .filter((a) => a.status === "active")
    .flatMap((a) => a.availability ?? [])
    .filter(
      (slot) =>
        slot.venue === v &&
        weekOf(slot.start) === week &&
        Date.parse(slot.start) - bookingCutoffHours * 60 * minute > now,
    )
    .map((slot) => ({
      startsAt: new Date(Date.parse(slot.start)).toISOString(),
      durationMinutes: availabilityDurationMinutes(slot),
    }))
    .toSorted((a, b) => a.startsAt.localeCompare(b.startsAt));
}

/** Students of a venue with lessons in their tier. */
export const venueStudents = (state: CrmState, v: LessonVenue) =>
  state.students.filter(
    (s) =>
      !s.archived &&
      studentAccess(state, s).lessons &&
      studentMatchesTrainingVenue(s, v),
  );
/** Those who can sign in, and so receive the email and book. */
export const openingRecipients = (state: CrmState, v: LessonVenue) =>
  venueStudents(state, v).filter(
    (s) => studentAccessEnabled(s) && s.access?.status === "active",
  );

export const openingsCommand = z.discriminatedUnion("action", [
  z.object({ action: z.literal("settings"), enabled: z.boolean(), time }),
  z.object({
    action: z.literal("priority"),
    studentId: z.string().min(1).max(200),
    priority: z
      .union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)])
      .nullable(),
  }),
  /** Opens a week now, when it did not open on Sunday by itself. */
  z.object({ action: z.literal("open"), week, venue }),
]);
export type OpeningsCommand = z.infer<typeof openingsCommand>;

function addOpenings(
  state: CrmState,
  settings: LessonOpenings,
  added: LessonOpening[],
  now: Date,
) {
  const oldest = addDays(dayOf(now), -60);
  return withOpenings(state, {
    ...settings,
    openings: [...settings.openings, ...added].filter((o) => o.week >= oldest),
  });
}

export function applyOpeningsCommand(
  state: CrmState,
  command: OpeningsCommand,
  now = new Date(),
): CrmState {
  const settings = lessonOpeningsOf(state);
  if (command.action === "priority") {
    const student = state.students.find(
      (s) => s.id === command.studentId && !s.archived,
    );
    if (!student) throw new Error("Studente non disponibile.");
    return {
      ...state,
      students: state.students.map((s) => {
        if (s !== student) return s;
        const next = { ...s };
        delete next.bookingPriority;
        return command.priority
          ? { ...next, bookingPriority: command.priority }
          : next;
      }),
    };
  }
  if (command.action === "settings") {
    const next = {
      ...settings,
      enabled: command.enabled,
      time: command.time,
    };
    // The week already running stays open to everybody, without emails.
    const running = weekStart(dayOf(now));
    const opened =
      command.enabled && !settings.enabled
        ? venue.options
            .filter((v) => !findOpening(settings, running, v))
            .map((v) => ({
              week: running,
              venue: v,
              opensAt: new Date(+now - 120 * minute).toISOString(),
              recipients: 0,
            }))
        : [];
    return addOpenings(state, next, opened, now);
  }
  if (!settings.enabled)
    throw new Error("Attiva prima l’apertura settimanale.");
  if (findOpening(settings, command.week, command.venue))
    throw new Error("Le iscrizioni di questa settimana sono già aperte.");
  if (!weekSlots(state, command.week, command.venue, +now).length)
    throw new Error(
      `Pubblica prima le disponibilità di ${trainingVenues[command.venue]} per questa settimana.`,
    );
  return addOpenings(
    state,
    settings,
    [
      {
        week: command.week,
        venue: command.venue,
        opensAt: now.toISOString(),
        recipients: openingRecipients(state, command.venue).length,
      },
    ],
    now,
  );
}

/** The job runs every hour on Sunday, at any minute of it. */
const aheadMinutes = 120;
/**
 * On Sunday, shortly before the chosen time: opens next week for every venue
 * with published periods. Nothing to do at any other moment.
 */
export function openNextWeek(state: CrmState, now = new Date()): CrmState {
  const settings = lessonOpeningsOf(state);
  const today = dayOf(now);
  const week = addDays(today, 1);
  if (!settings.enabled || weekStart(week) !== week) return state;
  const opensAt = romeToIso(`${today}T${settings.time}`);
  const wait = (Date.parse(opensAt) - +now) / minute;
  if (wait <= 0 || wait > aheadMinutes) return state;
  const opened = venue.options
    .filter(
      (v) =>
        !findOpening(settings, week, v) &&
        weekSlots(state, week, v, Date.parse(opensAt)).length,
    )
    .map((v) => ({
      week,
      venue: v,
      opensAt,
      recipients: openingRecipients(state, v).length,
    }));
  return opened.length ? addOpenings(state, settings, opened, now) : state;
}

/** Openings saved by a write, whose emails are to be sent. */
export function newOpenings(before: CrmState, after: CrmState) {
  const known = lessonOpeningsOf(before).openings;
  return lessonOpeningsOf(after).openings.filter(
    (o) =>
      o.recipients > 0 &&
      !known.some((k) => k.week === o.week && k.venue === o.venue),
  );
}

/** This week and the next ones with periods, and whether they are open. */
export function openingWeeks(state: CrmState, now = new Date()) {
  const settings = lessonOpeningsOf(state);
  const first = weekStart(dayOf(now));
  return [first, addDays(first, 7)].flatMap((week) =>
    venue.options.flatMap((v) => {
      const slots = weekSlots(state, week, v, +now).length;
      const opened = findOpening(settings, week, v);
      return slots ? [{ week, venue: v, slots, opened }] : [];
    }),
  );
}
