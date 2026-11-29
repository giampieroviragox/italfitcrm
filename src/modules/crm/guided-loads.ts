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

/**
 * Kilograms the percentages of an exercise refer to: the student's latest max
 * of the linked lift (the exercise itself when none is linked) with the plan's
 * RM, times the plan factor (3RM × 1.07 = estimated 1RM) and the lift factor
 * (Front Squat = Back Squat × 0.8).
 */
export function liftBasisKg(
  maxes: MaxRecord[] | undefined,
  exercise: Pick<WorkoutExercise, "lift" | "name">,
  loadBasis: WorkoutPlan["loadBasis"],
) {
  const lift = exercise.lift ?? { name: exercise.name };
  const basis = loadBasis ?? defaultLoadBasis;
  const key = normalize(lift.name);
  if (!key) return undefined;
  const group = currentMaxes(maxes ?? []).find(
    (g) => normalize(g.exercise) === key,
  );
  const record = group?.latest[basis.rm];
  if (!record) return undefined;
  return record.kg * basis.factor * (lift.factor ?? 1);
}

const kgFormat = new Intl.NumberFormat("it-IT", { maximumFractionDigits: 1 });
/** Rounded to the nearest 0.5 kg, as plates allow. */
export const roundKg = (kg: number) => Math.round(kg * 2) / 2;

/** "4 × 5 @ 65%" → "4 × 5 @ 65% (≈ 68 kg)" when the basis is known. */
export function annotateLoads(text: string, basisKg: number | undefined) {
  if (!basisKg) return text;
  return text.replace(
    /(\d{1,3}(?:[.,]\d+)?)\s*%(?!\s*\(≈)/g,
    (match, value: string) => {
      const percent = Number(value.replace(",", "."));
      if (!percent || percent > 150) return match;
      return `${match} (≈ ${kgFormat.format(roundKg((basisKg * percent) / 100))} kg)`;
    },
  );
}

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
    text: annotateLoads(p.text, liftBasisKg(maxes, exercise, loadBasis)),
  };
}

/** An exercise as a student sees it: sets of their level and the text to show. */
export type ShownExercise = WorkoutExercise & { shown?: string };
export const shownText = (exercise: ShownExercise) =>
  exercise.shown ??
  `${exercise.sets > 1 ? `${exercise.sets} × ` : ""}${exercise.reps}`;

/** Sessions of a plan at the student's level, with kg from their maxes. */
export function studentSessions(
  snapshot: Pick<WorkoutPlan, "sessions" | "loadBasis">,
  level: GuidedLevel | undefined,
  maxes: MaxRecord[] | undefined,
): (WorkoutPlan["sessions"][number] & { exercises: ShownExercise[] })[] {
  return snapshot.sessions.map((session) => ({
    ...session,
    exercises: session.exercises.map((exercise) => {
      if (!exercise.levels) {
        // Personalized plans: "4 × 6 @ 70%" gains kg too, sets unchanged.
        const text = shownText(exercise);
        const shown = annotateLoads(
          text,
          liftBasisKg(maxes, exercise, snapshot.loadBasis),
        );
        return shown === text ? exercise : { ...exercise, shown };
      }
      const p = studentPrescription(exercise, level, maxes, snapshot.loadBasis);
      return { ...exercise, sets: p.sets, shown: p.text };
    }),
  }));
}
