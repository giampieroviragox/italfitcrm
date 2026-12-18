import { z } from "zod";
import type { ArchivedKind } from "./archived-records.ts";
import { race, type Race } from "./cycle-feedback.ts";
import {
  emptyWallet,
  lessonCharge,
  remainingCredit,
  settleAdvances,
} from "./lesson-wallet.ts";
import type { CrmState, CrmStudent } from "./model.ts";
import {
  onlineSubscription,
  overlappingSubscription,
} from "./online-coaching.ts";
import { bodyMeasurement, testResult } from "./progress-records.ts";
import { maxRecord } from "./workout-log.ts";

const entry = <K extends ArchivedKind, T extends z.ZodType>(
  kind: K,
  record: T,
) =>
  z.object({
    kind: z.literal(kind),
    id: z.string().min(1).max(200),
    archivedAt: z.iso.datetime({ offset: true }),
    by: z.string().max(200).optional(),
    record,
  });
export const archivedRecords = z
  .array(
    z.discriminatedUnion("kind", [
      entry("subscription", onlineSubscription),
      entry("lesson", lessonCharge),
      entry("max", maxRecord),
      entry("measurement", bodyMeasurement),
      entry("test", testResult),
      entry("race", race),
    ]),
  )
  .max(5000);

const day = (value: string) => value.split("-").reverse().join("/");

/** Puts an archived record back where it was. */
export function restoreRecord(
  state: CrmState,
  studentId: string,
  id: string,
): CrmState {
  const student = state.students.find((s) => s.id === studentId && !s.archived);
  if (!student) throw new Error("Studente non disponibile.");
  const entry = student.archivedRecords?.find((r) => r.id === id);
  if (!entry) throw new Error("L’elemento non è più in archivio. Ricarica.");
  const back = <T extends { id: string }>(
    list: T[] | undefined,
    record: T,
    max = 500,
  ) => {
    if (list?.some((x) => x.id === record.id))
      throw new Error("Questo elemento è già presente nella scheda.");
    if ((list?.length ?? 0) >= max)
      throw new Error("Hai raggiunto il numero massimo di elementi salvati.");
    return [...(list ?? []), record];
  };
  let lessons = state.lessons;
  let patch: Partial<CrmStudent>;
  if (entry.kind === "subscription") {
    const clash = overlappingSubscription(
      student.onlineSubscriptions,
      entry.record,
    );
    if (clash)
      throw new Error(
        `In quel periodo c’è già un abbonamento (${day(clash.startsOn)} → ${day(clash.endsOn)}): archivialo o cambia le date prima di ripristinare questo.`,
      );
    patch = {
      onlineSubscriptions: back(
        student.onlineSubscriptions,
        entry.record,
        200,
      ).toSorted((a, b) => a.startsOn.localeCompare(b.startsOn)),
    };
  } else if (entry.kind === "lesson") {
    const wallet = student.lessonWallet ?? emptyWallet;
    const lesson = entry.record;
    if (lesson.creditId) {
      const credit = wallet.credits.find((c) => c.id === lesson.creditId);
      const needed = credit?.unit === "lessons" ? 1 : lesson.minutes;
      if (!credit || remainingCredit(wallet, credit) < needed)
        throw new Error(
          "Il pacchetto non ha più ore per questa lezione: aggiungile al pacchetto e riprova.",
        );
    }
    patch = {
      lessonWallet: settleAdvances({
        ...wallet,
        lessons: back(wallet.lessons, lesson),
      }),
    };
    lessons = lessons?.map((l) =>
      l.id === lesson.id && l.settlement
        ? {
            ...l,
            settlement: {
              ...l.settlement,
              participants: l.settlement.participants + 1,
            },
          }
        : l,
    );
  } else if (entry.kind === "max")
    patch = { maxes: back(student.maxes, entry.record) };
  else if (entry.kind === "measurement")
    patch = { measurements: back(student.measurements, entry.record) };
  else if (entry.kind === "test")
    patch = { testResults: back(student.testResults, entry.record) };
  else patch = { races: back<Race>(student.races, entry.record, 300) };
  return {
    ...state,
    lessons,
    students: state.students.map((s) =>
      s.id === studentId
        ? {
            ...s,
            ...patch,
            archivedRecords: s.archivedRecords!.filter((r) => r !== entry),
          }
        : s,
    ),
  };
}
