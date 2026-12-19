import { isDeepStrictEqual } from "node:util";
import type { CrmState } from "../model.ts";
import { prepareTransition } from "../transition.ts";
import type { Access } from "./auth";
import { isLive } from "../guided-subscriptions.ts";
import { HttpError } from "./errors.ts";
import { staffBookingVenueRestriction } from "../lesson-booking.ts";
export function validateStaffUpdate(
  current: CrmState,
  proposed: CrmState,
  access: Access,
): CrmState {
  for (const key of [
    "students",
    "tiers",
    "properties",
    "admins",
    "plans",
    "assignments",
    "lessons",
    "bookings",
  ] as const) {
    const before = current[key] ?? [],
      after = proposed[key] ?? [];
    if (before.some((x) => !after.some((y) => y.id === x.id)))
      throw new HttpError(
        400,
        "Archivia i record per conservarne i collegamenti.",
      );
  }
  const oldOwner = current.admins.find((a) => a.role === "owner"),
    newOwner = proposed.admins.find((a) => a.role === "owner");
  if (!oldOwner || !newOwner || oldOwner.id !== newOwner.id)
    throw new HttpError(403, "Il proprietario non può essere sostituito.");
  const adminData = (admins: CrmState["admins"]) =>
    JSON.stringify(
      admins.map((a) => ({
        id: a.id,
        name: a.name,
        avatarUrl: a.avatarUrl,
        email: a.email,
        role: a.role,
        status: a.status,
        teamRole: a.teamRole,
        permissions: a.permissions,
        compensationFees: a.compensationFees,
      })),
    );
  if (
    access.role !== "owner" &&
    adminData(current.admins) !== adminData(proposed.admins)
  )
    throw new HttpError(
      403,
      "Solo il proprietario può gestire gli amministratori.",
    );
  for (const a of proposed.admins) {
    const old = current.admins.find((x) => x.id === a.id);
    if (
      (!old && (a.role !== "admin" || a.status !== "draft")) ||
      (old && (a.role !== old.role || a.status !== old.status))
    )
      throw new HttpError(
        403,
        "I ruoli e gli accessi vengono gestiti dal server.",
      );
  }
  for (const a of proposed.admins) {
    const old = current.admins.find((x) => x.id === a.id);
    if (
      a.id !== access.record_id &&
      JSON.stringify(a.availability ?? []) !==
        JSON.stringify(old?.availability ?? [])
    )
      throw new HttpError(
        403,
        "Ogni amministratore gestisce solo le proprie disponibilità.",
      );
  }
  for (const key of ["students", "admins"] as const)
    for (const item of proposed[key]) {
      const old = current[key].find((x) => x.id === item.id);
      if (old?.access && old.email !== item.email)
        throw new HttpError(
          400,
          "L’email di un account già collegato non può essere modificata dalla scheda.",
        );
    }
  // Stripe would keep charging who the CRM no longer follows.
  for (const s of proposed.students) {
    const old = current.students.find((x) => x.id === s.id);
    const live = old?.guidedSubscriptions?.filter(isLive) ?? [];
    if (
      live.some(
        (sub) =>
          (s.archived && !old!.archived) ||
          (old!.guidedPrograms?.some((g) => g.category === sub.category) &&
            !s.guidedPrograms?.some((g) => g.category === sub.category)),
      )
    )
      throw new HttpError(
        400,
        "Ha un abbonamento attivo su Stripe: disdici prima quello, altrimenti continua a pagare.",
      );
  }
  const actor = {
    id: access.record_id,
    name:
      current.admins.find((a) => a.id === access.record_id)?.name ??
      "Amministratore",
  };
  const lessons = proposed.lessons?.map((lesson) => {
    const before = current.lessons?.find((item) => item.id === lesson.id);
    const next = { ...lesson };
    if (before?.settlement) next.settlement = before.settlement;
    else delete next.settlement;
    if (before?.settlement && !isDeepStrictEqual(before, next))
      throw new HttpError(409, "La lezione è già chiusa nel wallet.");
    return next;
  });
  const cleaned = {
    ...proposed,
    lessons,
    admins: proposed.admins.map((a) => ({
      ...a,
      access: current.admins.find((old) => old.id === a.id)?.access ?? null,
    })),
    students: proposed.students.map((s) => {
      const old = current.students.find((x) => x.id === s.id);
      return {
        ...s,
        access: old?.access ?? null,
        // Only the student changes their photo, from the student area.
        photo: old?.photo,
        lessonWallet: old?.lessonWallet,
        onlineSubscriptions: old?.onlineSubscriptions,
        onlineReceipts: old?.onlineReceipts,
        shopPurchases: old?.shopPurchases,
        guidedSubscriptions: old?.guidedSubscriptions,
        billingDetails: old?.billingDetails,
        archivedRecords: old?.archivedRecords,
        maxes: old?.maxes,
        measurements: old?.measurements,
        testResults: old?.testResults,
        cycleFeedback: old?.cycleFeedback,
        races: old?.races,
        intake: old?.intake,
        workoutEntries: old?.workoutEntries ?? [],
        notes: s.notes ?? old?.notes ?? [],
        revision: old?.revision ?? 0,
        history: old?.history ?? [],
      };
    }),
  };
  try {
    const previousBookings = new Map(
      (current.bookings ?? []).map((booking) => [booking.id, booking]),
    );
    const lessonsById = new Map(
      (lessons ?? []).map((lesson) => [lesson.id, lesson]),
    );
    for (const booking of cleaned.bookings ?? []) {
      const before = previousBookings.get(booking.id);
      if (
        booking.cancelled ||
        (before &&
          !before.cancelled &&
          before.lessonId === booking.lessonId &&
          before.studentId === booking.studentId)
      )
        continue;
      const lesson = lessonsById.get(booking.lessonId);
      if (!lesson) continue;
      const restriction = staffBookingVenueRestriction(
        cleaned,
        lesson,
        booking.studentId,
      );
      if (restriction) throw new Error(restriction);
    }
    return prepareTransition(current, cleaned, actor);
  } catch (error) {
    throw new HttpError(400, (error as Error).message);
  }
}
