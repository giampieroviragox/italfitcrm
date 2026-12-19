import type { WorkoutExercise, WorkoutPlan } from "./fitness-model.ts";
import { normalize } from "./model.ts";
import type { GuidedLevel } from "./plan-cycles.ts";
import type { PlanPaces } from "./run-paces.ts";
import { warmupExercises } from "./warmup.ts";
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
/**
 * Percentages that are not of a max: changes, cycling power, slopes, sets,
 * shares of the repetitions («50% delle max reps»).
 */
const notAMaxAfter =
  /^\s*(?:FTP|dell[ae] (?:tue )?(?:max|massime|rep|ripetizioni)|del (?:top set|carico|peso)|dell['’]ultim|rispetto|in (?:meno|più)|di (?:carico|meno|più|pendenza)|rpm|pendenza)/i;
const notAMaxBefore =
  /(?:(?:pendenza|tapis|salit|inclin|FTP|togli|riduci|aumenta)[^%]{0,12}|[×x*]\s*|\d\s?m\s*(?:@|all?['’]?)\s*)$/i;
/** Ergometers: their percentages are of the split, never of a lift. */
const ergometer =
  /\bski(?:\s?erg)?\b|\brow(?:er|ing|erg)?\s*(?:$|\d|·|erg|machine)|vogator|assault|\bbike\b|\bbici\b|cyclette|\berg\b/i;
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

/** «5RM» on its own, not «85% del 5RM», «5RM = …», «5RM × 0,80» or a test. */
const bareRm = /\b([135])\s?RM\b(?!\s*(?:[=×*(]|x\s*\d|stimat))/g;
const notAWeight =
  /(?:%(?:\s*\(≈[^)]*\))?\s*(?:del(?:l['’])?\s*)?(?:[A-Z]{1,3}\s)?|=\s*[\p{L}\s]*|\b(?:test|retest|trova(?:re)?(?: un| il)?|fino a(?:l)?|ramp|build-?up|verso (?:un|il)|nuovo)\s*(?:(?:un|il|tuo|al)\s)*)$/iu;
/** In the notes only a load to use: «poi 2 serie al 5RM», not «è il tuo 5RM». */
const loadBefore = /(?:@|\bal|\bcol|\bcon il|×|\dx)\s*(?:tuo\s)?$/i;

/** «3 × 3RM» → «3 × 3RM (≈ 100 kg)» when the student's max is known. */
export function annotateMaxes(
  text: string,
  basis: (rm: Rm) => number | undefined,
  notes = false,
) {
  return text.replace(bareRm, (match, rm: string, offset: number) => {
    const before = text.slice(0, offset);
    if (notAWeight.test(before) || (notes && !loadBefore.test(before)))
      return match;
    const kg = basis(Number(rm) as Rm);
    return kg ? `${match} (≈ ${kgFormat.format(roundKg(kg))} kg)` : match;
  });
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
  /** Paces that need a running time the student has not recorded yet. */
  missingPace?: string;
};
export const shownText = (exercise: ShownExercise) =>
  exercise.shown ??
  `${exercise.sets > 1 ? `${exercise.sets} × ` : ""}${exercise.reps}`;
export const shownNotes = (exercise: ShownExercise) =>
  exercise.shownNotes ?? exercise.notes;

/**
 * Sessions of a plan at the student's level, with kg from their maxes and, for
 * running, their own paces.
 */
export function studentSessions(
  snapshot: Pick<WorkoutPlan, "sessions" | "loadBasis">,
  level: GuidedLevel | undefined,
  maxes: MaxRecord[] | undefined,
  paces?: PlanPaces,
): (WorkoutPlan["sessions"][number] & { exercises: ShownExercise[] })[] {
  const paced = (text: string | undefined, about?: string) =>
    text && paces ? paces.annotate(text, about).text : text;
  // Split a written warm up before adding paces: their «5:40» is not a title.
  const warmup = (session: WorkoutPlan["sessions"][number]) => {
    const written = !session.warmup?.length;
    const steps = warmupExercises(session).map((w) => ({
      ...w,
      name: written ? paced(w.name)! : w.name,
      reps: paced(w.reps, w.name) ?? "",
      notes: paced(w.notes, w.name) ?? "",
    }));
    return {
      ...(steps.length ? { warmup: steps } : {}),
      preparation: written ? undefined : paced(session.preparation),
    };
  };
  return snapshot.sessions.map((session) => ({
    ...session,
    ...(paces
      ? {
          ...warmup(session),
          guidance: paced(session.guidance),
          cooldown: paced(session.cooldown),
        }
      : {}),
    exercises: session.exercises.map((exercise): ShownExercise => {
      const found = exerciseBasis(maxes, exercise, snapshot.loadBasis);
      const erg = ergometer.test(exercise.name);
      // Which max the text asks for, to suggest it when it is missing.
      const asked: number[] = [];
      const basis = (rm?: Rm) => {
        const kg = found(rm);
        if (kg === undefined) asked.push(rm ?? snapshot.loadBasis?.rm ?? 1);
        return kg;
      };
      const missingPaces: string[] = [];
      const annotate = (text: string, notes = false) => {
        let out = text;
        if (!erg) {
          out = annotateLoads(out, basis);
          if (!exercise.test) out = annotateMaxes(out, basis, notes);
        }
        const pace = paces?.annotate(out, exercise.name);
        if (pace?.missing) missingPaces.push(pace.missing);
        return pace?.text ?? out;
      };
      const p = exercise.levels && levelPrescription(exercise, level);
      const text = p ? p.text : shownText(exercise);
      const shown = annotate(text);
      const notes = annotate(exercise.notes, true);
      const extra = {
        // A test is there to find the max: nothing to record before it.
        ...(exercise.test ? {} : missingMax(exercise, asked)),
        ...(missingPaces.length ? { missingPace: missingPaces[0] } : {}),
      };
      // Nothing to add: the same object, so nothing changes on screen.
      if (
        !p &&
        shown === text &&
        notes === exercise.notes &&
        !Object.keys(extra).length
      )
        return exercise;
      return {
        ...exercise,
        ...(p ? { sets: p.sets } : {}),
        ...(p || shown !== text ? { shown } : {}),
        ...(notes === exercise.notes ? {} : { shownNotes: notes }),
        ...extra,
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
