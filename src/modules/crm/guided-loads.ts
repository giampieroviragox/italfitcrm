import type { WorkoutExercise, WorkoutPlan } from "./fitness-model.ts";
import { normalize } from "./model.ts";
import type { GuidedLevel } from "./plan-cycles.ts";
import { currentMaxes, type MaxRecord } from "./workout-log.ts";

/** What a student does for an exercise at their level. */
export function levelPrescription(
  exercise: Pick<WorkoutExercise, "sets" | "reps" | "levels">,
  level: GuidedLevel | undefined,
) {
  if (exercise.levels) {
    const text =
      (level === "advanced"
        ? exercise.levels.advanced
        : exercise.levels.base) ||
      exercise.levels.base ||
      exercise.levels.advanced;
    // "4 × 5 @ 65%", "4x8", "3 x 10/gamba": the leading number is the set count.
    const sets = Number(/^\s*(\d{1,2})\s*[×x]/i.exec(text)?.[1] ?? 0);
    return {
      text,
      sets: sets >= 1 && sets <= 20 ? sets : Math.max(1, exercise.sets),
    };
  }
  return {
    text: `${exercise.sets > 1 ? `${exercise.sets} × ` : ""}${exercise.reps}`,
    sets: exercise.sets,
  };
}

/** Plans without a load basis read percentages on the 1RM. */
const defaultLoadBasis = { rm: 1, factor: 1 } as const;
type Rm = 1 | 3 | 5;

/** Epley: the 1RM estimated from a max for more reps, and back. */
const oneRmFrom = (kg: number, reps: Rm) =>
  reps === 1 ? kg : kg * (1 + reps / 30);
const rmFrom = (oneRm: number, reps: Rm) =>
  reps === 1 ? oneRm : oneRm / (1 + reps / 30);

/** Same lift, different names used in plans and in the maxes. */
const liftAliases = [
  ["back squat", "squat", "squat con bilanciere", "back squat con bilanciere"],
  ["front squat"],
  ["panca piana", "bench press", "panca piana con bilanciere", "panca"],
  ["stacco da terra", "deadlift", "stacco", "stacco con bilanciere"],
  ["military press", "overhead press", "lento avanti", "strict press"],
  ["trap bar deadlift", "stacco con trap bar"],
  ["hip thrust", "hip thrust con bilanciere"],
].map((family) => family.map((name) => normalize(name)));

/**
 * The lift an exercise name refers to: «A1. Front squat · back-off» →
 * «front squat». Labels, variants after «·» and brackets are dropped.
 */
export function liftKey(name: string) {
  return normalize(
    name
      .replace(/^\s*(?:[A-Z]\d{0,2}[.)]|\d{1,2}[.)])\s*/u, "")
      .split(" · ")[0]!
      .replace(/\([^)]*\)/g, " "),
  );
}

function maxGroup(maxes: MaxRecord[] | undefined, name: string) {
  const key = liftKey(name);
  if (!key) return undefined;
  const groups = currentMaxes(maxes ?? []);
  const exact = groups.find((g) => liftKey(g.exercise) === key);
  if (exact) return exact;
  const family = liftAliases.find((f) => f.includes(key));
  const alias =
    family && groups.find((g) => family.includes(liftKey(g.exercise)));
  if (alias) return alias;
  // «Panca piana» also covers «Panca piana con fermo»: every word of the max.
  const words = new Set(key.split(" "));
  return groups
    .filter((g) => {
      const own = liftKey(g.exercise).split(" ");
      return own.join(" ").length >= 5 && own.every((w) => words.has(w));
    })
    .toSorted((a, b) => b.exercise.length - a.exercise.length)[0];
}

/**
 * Kilograms the percentages of an exercise refer to: the student's latest max
 * of the linked lift (the exercise itself when none is linked) with the plan's
 * RM, times the plan factor (3RM × 1.07 = estimated 1RM) and the lift factor
 * (Front Squat = Back Squat × 0.8). `rm` comes from the text («85% del 5RM»)
 * and then wins over the plan basis. Without that max, it is estimated from
 * another one of the same lift.
 */
export function liftBasisKg(
  maxes: MaxRecord[] | undefined,
  exercise: Pick<WorkoutExercise, "lift" | "name">,
  loadBasis: WorkoutPlan["loadBasis"],
  rm?: Rm,
) {
  const lift = exercise.lift ?? { name: exercise.name };
  const basis = rm ? { rm, factor: 1 } : (loadBasis ?? defaultLoadBasis);
  const group = maxGroup(maxes, lift.name);
  if (!group) return undefined;
  let kg = group.latest[basis.rm]?.kg;
  if (kg === undefined) {
    const known = ([1, 3, 5] as const)
      .map((reps) => group.latest[reps])
      .filter((r): r is MaxRecord => Boolean(r))
      .toSorted(
        (a, b) => Math.abs(a.reps - basis.rm) - Math.abs(b.reps - basis.rm),
      )[0];
    if (!known) return undefined;
    kg = rmFrom(oneRmFrom(known.kg, known.reps), basis.rm);
  }
  return kg * basis.factor * (lift.factor ?? 1);
}

const kgFormat = new Intl.NumberFormat("it-IT", { maximumFractionDigits: 1 });
/** Rounded to the nearest 0.5 kg, as plates allow. */
export const roundKg = (kg: number) => Math.round(kg * 2) / 2;

/** A fixed basis, or one chosen by the RM written next to the percentage. */
export type LoadBasisKg =
  number | ((rm?: Rm) => number | undefined) | undefined;

const percent = (value: string) => Number(value.replace(",", "."));
/** Percentages that are not of a max: changes, cycling power, slopes, sets. */
const notAMaxAfter =
  /^\s*(?:FTP|del (?:top set|carico|peso)|dell['’]ultim|rispetto|in (?:meno|più)|di (?:carico|meno|più|pendenza)|rpm|pendenza)/i;
const notAMaxBefore =
  /(?:(?:pendenza|tapis|salit|inclin|FTP|togli|riduci|aumenta)[^%]{0,12}|[×x*]\s*)$/i;
const rmMarker =
  /^\s*(?:del(?:l['’])?\s*|di\s*)?(?:([135])\s?RM\b|W([135])\b|[A-Z]{1,2}([135])\b)/;

/**
 * «4 × 5 @ 65%» → «4 × 5 @ 65% (≈ 68 kg)», «65–70% del 5RM» → «65–70% (≈ 52–56 kg)
 * del 5RM» when the basis is known. Changes («−10%», «+5%»), FTP, slopes and
 * percentages under 30% are left as written.
 */
export function annotateLoads(text: string, basis: LoadBasisKg) {
  if (!basis || !text) return text;
  return text.replace(
    /(?<![+\-−–\d.,])(\d{1,3}(?:[.,]\d+)?)(?:\s*[–-]\s*(\d{1,3}(?:[.,]\d+)?))?\s*%(?!\s*\(≈)/g,
    (match, low: string, high: string | undefined, offset: number) => {
      const after = text.slice(
        offset + match.length,
        offset + match.length + 28,
      );
      const before = text.slice(Math.max(0, offset - 24), offset);
      if (notAMaxAfter.test(after) || notAMaxBefore.test(before)) return match;
      const values = [percent(low), ...(high ? [percent(high)] : [])];
      if (values.some((v) => !v || v < 30 || v > 150)) return match;
      const marker = rmMarker.exec(after);
      const rm = Number(marker?.[1] ?? marker?.[2] ?? marker?.[3] ?? 0) as
        Rm | 0;
      const kg = typeof basis === "number" ? basis : basis(rm || undefined);
      if (!kg) return match;
      const loads = values.map((v) => kgFormat.format(roundKg((kg * v) / 100)));
      return `${match} (≈ ${loads.join("–")} kg)`;
    },
  );
}

/** The basis of an exercise, following the RM written next to a percentage. */
const exerciseBasis =
  (
    maxes: MaxRecord[] | undefined,
    exercise: Pick<WorkoutExercise, "lift" | "name">,
    loadBasis: WorkoutPlan["loadBasis"],
  ) =>
  (rm?: Rm) =>
    liftBasisKg(maxes, exercise, loadBasis, rm);

/** Text shown to a student, with kg when their max is known. */
export function studentPrescription(
  exercise: WorkoutExercise,
  level: GuidedLevel | undefined,
  maxes: MaxRecord[] | undefined,
  loadBasis: WorkoutPlan["loadBasis"],
) {
  const p = levelPrescription(exercise, level);
  return {
    ...p,
    text: annotateLoads(p.text, exerciseBasis(maxes, exercise, loadBasis)),
  };
}

/** An exercise as a student sees it: sets of their level, text and notes with kg. */
export type ShownExercise = WorkoutExercise & {
  shown?: string;
  shownNotes?: string;
  /** Percentages of a max the student has not recorded yet: which one. */
  missingMax?: string;
};
export const shownText = (exercise: ShownExercise) =>
  exercise.shown ??
  `${exercise.sets > 1 ? `${exercise.sets} × ` : ""}${exercise.reps}`;
export const shownNotes = (exercise: ShownExercise) =>
  exercise.shownNotes ?? exercise.notes;

/** Sessions of a plan at the student's level, with kg from their maxes. */
export function studentSessions(
  snapshot: Pick<WorkoutPlan, "sessions" | "loadBasis">,
  level: GuidedLevel | undefined,
  maxes: MaxRecord[] | undefined,
): (WorkoutPlan["sessions"][number] & { exercises: ShownExercise[] })[] {
  return snapshot.sessions.map((session) => ({
    ...session,
    exercises: session.exercises.map((exercise): ShownExercise => {
      const found = exerciseBasis(maxes, exercise, snapshot.loadBasis);
      // Which max the percentages ask for, to suggest it when it is missing.
      const asked: number[] = [];
      const basis = (rm?: Rm) => {
        const kg = found(rm);
        if (kg === undefined) asked.push(rm ?? snapshot.loadBasis?.rm ?? 1);
        return kg;
      };
      // Percentages in the notes («Al 78% del 5RM») gain kg too.
      const notes = annotateLoads(exercise.notes, basis);
      const withNotes = notes === exercise.notes ? {} : { shownNotes: notes };
      if (!exercise.levels) {
        // Personalized plans: "4 × 6 @ 70%" gains kg too, sets unchanged.
        const text = shownText(exercise);
        const shown = annotateLoads(text, basis);
        const missing = missingMax(exercise, asked);
        if (shown === text && notes === exercise.notes && !missing.missingMax)
          return exercise;
        return {
          ...exercise,
          ...(shown === text ? {} : { shown }),
          ...withNotes,
          ...missing,
        };
      }
      const p = levelPrescription(exercise, level);
      const text = annotateLoads(p.text, basis);
      return {
        ...exercise,
        sets: p.sets,
        shown: text,
        ...withNotes,
        ...missingMax(exercise, asked),
      };
    }),
  }));
}

/** «5RM di Panca piana» when the percentages found no max to use. */
function missingMax(
  exercise: Pick<WorkoutExercise, "lift" | "name">,
  asked: number[],
): { missingMax?: string } {
  if (!asked.length) return {};
  const name = (exercise.lift?.name ?? exercise.name)
    .replace(/^\s*(?:[A-Z]\d{0,2}[.)]|\d{1,2}[.)])\s*/u, "")
    .split(" · ")[0]!
    .trim();
  return { missingMax: `${asked[0]}RM di ${name}` };
}
