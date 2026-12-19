import type { PlanAssignment, WorkoutPlan } from "./fitness-model.ts";
import type { CrmState, CrmStudent } from "./model.ts";
import {
  activePlans,
  assignmentPeriod,
  byStart,
  cycleEnd,
  dueWithinDays,
  formatDay,
  guidedCategories,
  guidedState,
  runningAssignments,
  shiftDay,
  type GuidedCategory,
  type GuidedEnrollment,
  type GuidedLevel,
  type GuidedState,
} from "./plan-cycles.ts";
import { studentAccess } from "./tier-access.ts";

/**
 * Where a subscriber of a guided program stands: the next block to assign,
 * a block nobody published yet, a running cycle, a start still ahead, or a
 * student who followed the program and left it.
 */
export type GuidedStatus =
  "ready" | "waiting" | "running" | "upcoming" | "left";
export const guidedStatusLabels: Record<GuidedStatus, string> = {
  ready: "Da assegnare",
  waiting: "In attesa",
  running: "In corso",
  upcoming: "Da iniziare",
  left: "Non più iscritto",
};

export interface GuidedRow {
  student: CrmStudent;
  category: GuidedCategory;
  /** Missing when the student left the program. */
  enrollment?: GuidedEnrollment;
  level: GuidedLevel;
  /** Every block received, archived ones included. */
  track: PlanAssignment[];
  running?: PlanAssignment;
  /** The last block received that still counts. */
  latest?: PlanAssignment;
  state: GuidedState;
  status: GuidedStatus;
  /** The tier includes guided programs: without it no block can be given. */
  enabled: boolean;
}

/** One student in one guided program; undefined if they never followed it. */
export function guidedRow(
  state: CrmState,
  student: CrmStudent,
  category: GuidedCategory,
  today: string,
): GuidedRow | undefined {
  const enrollment = student.guidedPrograms?.find(
    (g) => g.category === category,
  );
  const track = (state.assignments ?? []).filter(
    (a) => a.studentId === student.id && a.guidedCategory === category,
  );
  if (!enrollment && !track.length) return undefined;
  const running = runningAssignments(track, today)[0];
  const latest = byStart(activePlans(track)).at(-1);
  const next = guidedState(
    state.plans,
    category,
    track,
    today,
    enrollment?.startsOn,
  );
  const status: GuidedStatus = !enrollment
    ? "left"
    : next.state === "due"
      ? next.dueOn > shiftDay(today, dueWithinDays)
        ? "upcoming"
        : next.plan
          ? "ready"
          : "waiting"
      : running
        ? "running"
        : "upcoming";
  return {
    student,
    category,
    enrollment,
    level: enrollment?.level ?? latest?.level ?? "base",
    track,
    running,
    latest,
    state: next,
    status,
    enabled: studentAccess(state, student).guided === true,
  };
}

const fullName = (s: CrmStudent) => `${s.lastName} ${s.firstName}`;

/** Students of the guided programs, by name; those who left come last. */
export function guidedRows(
  state: CrmState,
  today: string,
  category?: GuidedCategory,
) {
  return state.students
    .filter((s) => !s.archived)
    .flatMap((student) =>
      guidedCategories.flatMap(({ id }) => {
        if (category && id !== category) return [];
        const row = guidedRow(state, student, id, today);
        return row ? [row] : [];
      }),
    )
    .toSorted(
      (a, b) =>
        Number(a.status === "left") - Number(b.status === "left") ||
        fullName(a.student).localeCompare(fullName(b.student), "it"),
    );
}

/** A row whose next block is published and can be given now. */
export type AssignableRow = GuidedRow & {
  state: Extract<GuidedState, { state: "due" }> & { plan: WorkoutPlan };
};
export const isAssignable = (row: GuidedRow): row is AssignableRow =>
  Boolean(row.enrollment) &&
  row.enabled &&
  row.state.state === "due" &&
  Boolean(row.state.plan);

const dueOn = (row: GuidedRow) =>
  row.state.state === "due" ? row.state.dueOn : "";

/** Blocks to give, soonest first. */
export const guidedReady = (rows: GuidedRow[]) =>
  rows
    .filter((r) => r.status === "ready")
    .toSorted((a, b) => dueOn(a).localeCompare(dueOn(b)));

/** Blocks somebody is waiting for and nobody has published, soonest first. */
export function guidedMissingBlocks(state: CrmState, rows: GuidedRow[]) {
  const blocks = new Map<
    string,
    {
      category: GuidedCategory;
      blockNumber: number;
      dueOn: string;
      draft?: WorkoutPlan;
      students: CrmStudent[];
    }
  >();
  for (const row of rows) {
    if (row.status !== "waiting" || row.state.state !== "due") continue;
    const { blockNumber, dueOn } = row.state;
    const key = `${row.category}:${blockNumber}`;
    const block = blocks.get(key) ?? {
      category: row.category,
      blockNumber,
      dueOn,
      draft: state.plans?.find(
        (p) =>
          p.guidedCategory === row.category &&
          p.blockNumber === blockNumber &&
          p.status === "draft",
      ),
      students: [],
    };
    block.students.push(row.student);
    if (dueOn < block.dueOn) block.dueOn = dueOn;
    blocks.set(key, block);
  }
  return [...blocks.values()].toSorted((a, b) =>
    a.dueOn.localeCompare(b.dueOn),
  );
}

/** Gives each student the block shown to the admin, for four weeks. */
export function assignGuidedBlocks(
  state: CrmState,
  rows: AssignableRow[],
  now = new Date(),
): CrmState {
  const items = rows.map(({ student, category, level, state: due }) => {
    const from = state.plans?.find((p) => p.id === due.plan.id);
    if (
      !from ||
      from.status !== "published" ||
      from.blockNumber !== due.blockNumber
    )
      throw new Error("Un blocco è cambiato nel frattempo. Riprova.");
    const item: PlanAssignment = {
      id: crypto.randomUUID(),
      studentId: student.id,
      planId: from.id,
      month: due.dueOn.slice(0, 7),
      startsOn: due.dueOn,
      endsOn: cycleEnd(due.dueOn),
      guidedCategory: category,
      blockNumber: from.blockNumber,
      level,
      createdAt: now.toISOString(),
      snapshot: structuredClone({
        title: from.title,
        description: from.description,
        sessions: from.sessions,
        ...(from.program ? { program: from.program } : {}),
        ...(from.intro ? { intro: from.intro } : {}),
        ...(from.weeks ? { weeks: from.weeks } : {}),
        ...(from.loadBasis ? { loadBasis: from.loadBasis } : {}),
      }),
    };
    return item;
  });
  return { ...state, assignments: [...(state.assignments ?? []), ...items] };
}

/** Changes, adds or (with undefined) ends a student's enrollment. */
export function setGuidedEnrollment(
  state: CrmState,
  studentId: string,
  category: GuidedCategory,
  enrollment: Omit<GuidedEnrollment, "category"> | undefined,
): CrmState {
  return {
    ...state,
    students: state.students.map((s) => {
      if (s.id !== studentId) return s;
      const list = s.guidedPrograms ?? [];
      const next = enrollment && { category, ...enrollment };
      return {
        ...s,
        guidedPrograms: !next
          ? list.filter((g) => g.category !== category)
          : list.some((g) => g.category === category)
            ? list.map((g) => (g.category === category ? next : g))
            : [...list, next],
      };
    }),
  };
}

/** One line on where a subscriber stands. */
export function guidedStateText(state: GuidedState, today: string) {
  const block = state.blockNumber ? `Blocco ${state.blockNumber}` : "Ciclo";
  if (state.state === "running")
    return `${block} in corso fino al ${formatDay(state.endsOn)}`;
  if (state.state === "planned")
    return `${block} già pronto: inizia il ${formatDay(state.startsOn)}`;
  if (!state.plan) return `Aspetta il ${block}: non è ancora pubblicato`;
  if (state.dueOn === today) return `Da assegnare: ${block} da oggi`;
  return state.dueOn < today
    ? `Da assegnare: ${block} (il ciclo è iniziato il ${formatDay(state.dueOn)})`
    : `Da assegnare: ${block} dal ${formatDay(state.dueOn)}`;
}

/** Blocks of a program in order, archived ones apart. */
export function programBlocks(
  plans: WorkoutPlan[] | undefined,
  category: GuidedCategory,
) {
  const all = (plans ?? [])
    .filter((p) => p.guidedCategory === category)
    .toSorted(
      (a, b) =>
        (a.blockNumber ?? 999) - (b.blockNumber ?? 999) ||
        a.title.localeCompare(b.title, "it"),
    );
  return {
    blocks: all.filter((p) => p.status !== "archived"),
    archived: all.filter((p) => p.status === "archived"),
    nextNumber: Math.max(0, ...all.map((b) => b.blockNumber ?? 0)) + 1,
  };
}

/** The blocks of a program seen by one student: received, next, still to come. */
export function blockSlots(
  plans: WorkoutPlan[] | undefined,
  row: Pick<GuidedRow, "category" | "track" | "state">,
) {
  const { blocks } = programBlocks(plans, row.category);
  const given = row.track.filter((a) => !a.archivedAt);
  const last = Math.max(
    row.state.blockNumber ?? 1,
    ...blocks.map((b) => b.blockNumber ?? 0),
    ...given.map((a) => a.blockNumber ?? 1),
  );
  return Array.from({ length: last }, (_, i) => {
    const number = i + 1;
    const assignment = given
      .filter((a) => (a.blockNumber ?? 1) === number)
      .toSorted((a, b) =>
        assignmentPeriod(b).startsOn.localeCompare(
          assignmentPeriod(a).startsOn,
        ),
      )[0];
    const plan =
      blocks.find(
        (b) => b.blockNumber === number && b.status === "published",
      ) ?? blocks.find((b) => b.blockNumber === number);
    return { number, assignment, plan };
  });
}
