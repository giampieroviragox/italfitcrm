import type { CrmStudent } from "./model.ts";
import type { LessonWallet } from "./lesson-wallet.ts";
import type { OnlineSubscription } from "./online-coaching.ts";
import type { BodyMeasurement, TestResult } from "./progress-records.ts";
import type { Race } from "./cycle-feedback.ts";
import type { MaxRecord } from "./workout-log.ts";

/** What can be set aside from a student's record, and brought back. */
export interface ArchivedKinds {
  subscription: OnlineSubscription;
  lesson: LessonWallet["lessons"][number];
  max: MaxRecord;
  measurement: BodyMeasurement;
  test: TestResult;
  race: Race;
}
export type ArchivedKind = keyof ArchivedKinds;
export type ArchivedRecord = {
  [K in ArchivedKind]: {
    kind: K;
    id: string;
    archivedAt: string;
    /** Team member who archived it; absent when the student did. */
    by?: string;
    record: ArchivedKinds[K];
  };
}[ArchivedKind];

/**
 * Nothing is deleted from a student's record: what is taken away moves here,
 * out of every list and total, until someone restores it.
 */
export function putAside<K extends ArchivedKind>(
  student: Pick<CrmStudent, "archivedRecords">,
  kind: K,
  records: ArchivedKinds[K][],
  now: Date,
  by?: string,
): Pick<CrmStudent, "archivedRecords"> {
  if (!records.length) return {};
  const added = records.map((record) => ({
    kind,
    id: record.id,
    archivedAt: now.toISOString(),
    ...(by ? { by } : {}),
    record,
  })) as ArchivedRecord[];
  return { archivedRecords: [...(student.archivedRecords ?? []), ...added] };
}

/** The archived records of some kinds, latest first. */
export const archivedOf = <K extends ArchivedKind>(
  student: Pick<CrmStudent, "archivedRecords">,
  ...kinds: K[]
) =>
  (student.archivedRecords ?? [])
    .filter((r): r is Extract<ArchivedRecord, { kind: K }> =>
      (kinds as ArchivedKind[]).includes(r.kind),
    )
    .toSorted((a, b) => b.archivedAt.localeCompare(a.archivedAt));

/** The question before archiving, for the team or for the student. */
export const archiveQuestion = (what: string, staff: boolean) =>
  `Archiviare ${what}? ${staff ? "Lo ritrovi in «Archiviati» e puoi ripristinarlo." : "Se cambi idea, il team può ripristinarlo."}`;
