import { putAside } from "./archived-records.ts";
import { z } from "zod";
import { validDate, type CrmState, type CrmStudent } from "./model.ts";

/**
 * Body measurements and fitness tests over time (call with Giorgio, 30/11:
 * weight and circumferences charts, predefined tests with the date, paces
 * computed from running tests). Students record them from their area; the
 * team can record them too. Records entered by the team can only be removed
 * by the team, like maxes.
 */

const identifier = z.string().min(1).max(200);
const day = z.string().refine(validDate, "Data non valida.");
const staffName = z.string().trim().min(1).max(120);
const size = (min: number, max: number) => z.number().min(min).max(max);

/** Measures of the body, as in the initial questionnaire (plus hips). */
export const bodyMetrics = [
  { key: "weightKg", label: "Peso", unit: "kg", min: 25, max: 300 },
  { key: "waistCm", label: "Vita", unit: "cm", min: 30, max: 250 },
  { key: "hipsCm", label: "Fianchi", unit: "cm", min: 30, max: 250 },
  { key: "chestCm", label: "Petto", unit: "cm", min: 30, max: 250 },
  { key: "armCm", label: "Braccio", unit: "cm", min: 10, max: 100 },
  { key: "thighCm", label: "Coscia", unit: "cm", min: 20, max: 150 },
] as const;
export type BodyMetric = (typeof bodyMetrics)[number]["key"];

const measurementValues = Object.fromEntries(
  bodyMetrics.map((m) => [m.key, size(m.min, m.max).optional()]),
) as Record<BodyMetric, z.ZodOptional<z.ZodNumber>>;
const measurementInput = z
  .object({ date: day, ...measurementValues })
  .refine(
    (m) => bodyMetrics.some((metric) => m[metric.key] !== undefined),
    "Inserisci almeno una misura.",
  );
export type MeasurementInput = z.infer<typeof measurementInput>;
export const bodyMeasurement = z.object({
  id: identifier,
  date: day,
  ...measurementValues,
  createdAt: z.iso.datetime({ offset: true }),
  recordedBy: staffName.optional(),
});
export type BodyMeasurement = z.infer<typeof bodyMeasurement>;
export const bodyMeasurements = z.array(bodyMeasurement).max(500);

/**
 * Provisional catalogue of tests, to be replaced with Giorgio's list. The id
 * stays stable once results exist; `better` says which way is progress.
 */
export const fitnessTests = [
  // Running: the result gives the estimated paces.
  {
    id: "cooper",
    group: "Corsa",
    label: "Test di Cooper (12 minuti)",
    unit: "m",
    better: "higher",
    distance: undefined,
    description: "Corri il più possibile in 12 minuti e annota i metri.",
  },
  {
    id: "run-1k",
    group: "Corsa",
    label: "1 km al massimo",
    unit: "time",
    better: "lower",
    distance: 1000,
    description: "Dopo il riscaldamento, 1 km il più veloce possibile.",
  },
  {
    id: "run-2k",
    group: "Corsa",
    label: "2 km al massimo",
    unit: "time",
    better: "lower",
    distance: 2000,
    description: "2 km il più veloce possibile (2 km TT).",
  },
  {
    id: "run-3k",
    group: "Corsa",
    label: "3 km al massimo",
    unit: "time",
    better: "lower",
    distance: 3000,
    description: "3 km il più veloce possibile (P3K).",
  },
  {
    id: "run-5k",
    group: "Corsa",
    label: "5 km al massimo",
    unit: "time",
    better: "lower",
    distance: 5000,
    description: "5 km il più veloce possibile, anche in gara.",
  },
  {
    id: "run-10k",
    group: "Corsa",
    label: "10 km al massimo",
    unit: "time",
    better: "lower",
    distance: 10000,
    description: "10 km il più veloce possibile, anche in gara.",
  },
  {
    id: "run-21k",
    group: "Corsa",
    label: "Mezza maratona (21,1 km)",
    unit: "time",
    better: "lower",
    distance: 21097.5,
    description: "Il tuo tempo sulla mezza maratona, in gara o in allenamento.",
  },
  {
    id: "run-42k",
    group: "Corsa",
    label: "Maratona (42,2 km)",
    unit: "time",
    better: "lower",
    distance: 42195,
    description: "Il tuo tempo sulla maratona.",
  },
  // Ergometers.
  {
    id: "row-2k",
    group: "Ergometri",
    label: "Vogatore 2000 m",
    unit: "time",
    better: "lower",
    distance: undefined,
    description: "2000 m al vogatore a ritmo sostenuto.",
  },
  {
    id: "ski-1k",
    group: "Ergometri",
    label: "SkiErg 1000 m",
    unit: "time",
    better: "lower",
    distance: undefined,
    description: "1000 m allo SkiErg al massimo.",
  },
  // Repetitions.
  {
    id: "squat-4min",
    group: "Ripetizioni",
    label: "Squat a corpo libero in 4 minuti",
    unit: "reps",
    better: "higher",
    distance: undefined,
    description: "Più squat possibili in 4 minuti, tecnica corretta.",
  },
  {
    id: "push-up-max",
    group: "Ripetizioni",
    label: "Piegamenti massimi",
    unit: "reps",
    better: "higher",
    distance: undefined,
    description: "Piegamenti consecutivi fino a cedimento tecnico.",
  },
  {
    id: "pull-up-max",
    group: "Ripetizioni",
    label: "Trazioni massime",
    unit: "reps",
    better: "higher",
    distance: undefined,
    description: "Trazioni consecutive a presa prona, senza slancio.",
  },
  {
    id: "burpee-5min",
    group: "Ripetizioni",
    label: "Burpee in 5 minuti",
    unit: "reps",
    better: "higher",
    distance: undefined,
    description: "Più burpee possibili in 5 minuti.",
  },
  // Core and carries.
  {
    id: "plank",
    group: "Core e carry",
    label: "Plank (tenuta massima)",
    unit: "time",
    better: "higher",
    distance: undefined,
    description: "Plank sugli avambracci fino a cedimento della posizione.",
  },
  {
    id: "dead-bug",
    group: "Core e carry",
    label: "Dead bug in 1 minuto",
    unit: "reps",
    better: "higher",
    distance: undefined,
    description: "Ripetizioni controllate in 1 minuto, schiena a terra.",
  },
  {
    id: "farmer-carry",
    group: "Core e carry",
    label: "Farmer carry (distanza massima)",
    unit: "m",
    better: "higher",
    distance: undefined,
    description: "Metri senza appoggiare i pesi; indica il carico per mano.",
  },
] as const;
export type FitnessTest = (typeof fitnessTests)[number];
export type FitnessTestId = FitnessTest["id"];
export const fitnessTest = (id: string) =>
  fitnessTests.find((t) => t.id === id);
/** Distances a student has a pace for; `main` ones are always listed. */
export const runDistances = [
  { id: "run-1k", km: 1, label: "1 km", main: false },
  { id: "run-2k", km: 2, label: "2 km", main: false },
  { id: "run-3k", km: 3, label: "3 km", main: true },
  { id: "run-5k", km: 5, label: "5 km", main: true },
  { id: "run-10k", km: 10, label: "10 km", main: true },
  { id: "run-21k", km: 21.0975, label: "21 km (mezza)", main: true },
  { id: "run-42k", km: 42.195, label: "42 km (maratona)", main: true },
] as const satisfies readonly {
  id: FitnessTestId;
  km: number;
  label: string;
  main: boolean;
}[];
export type RunDistance = (typeof runDistances)[number];
export const testUnitLabels = {
  m: "metri",
  time: "tempo",
  reps: "ripetizioni",
} as const;

const testInput = z.object({
  test: z.enum(
    fitnessTests.map((t) => t.id) as [FitnessTestId, ...FitnessTestId[]],
  ),
  date: day,
  /** Metres, seconds or repetitions, as the test says. */
  value: z.number().positive().max(100_000),
  /** Load per hand or of the implement, when the test has one. */
  loadKg: z.number().positive().max(300).optional(),
  notes: z.string().trim().max(300).optional(),
});
export const testResult = testInput.extend({
  id: identifier,
  createdAt: z.iso.datetime({ offset: true }),
  recordedBy: staffName.optional(),
});
export type TestResult = z.infer<typeof testResult>;
export const testResults = z.array(testResult).max(500);

export const progressCommand = z.discriminatedUnion("action", [
  z.object({ action: z.literal("addMeasurement"), record: measurementInput }),
  z.object({ action: z.literal("removeMeasurement"), id: identifier }),
  z.object({ action: z.literal("addTest"), record: testInput }),
  z.object({ action: z.literal("removeTest"), id: identifier }),
]);
export type ProgressCommand = z.infer<typeof progressCommand>;

export function applyProgressCommand(
  state: CrmState,
  studentId: string,
  command: ProgressCommand,
  today: string,
  now = new Date(),
  /** Coach name when the team records it on the student's profile. */
  staff?: string,
): CrmState {
  const student = state.students.find(
    (s) =>
      s.id === studentId &&
      !s.archived &&
      (staff !== undefined || !s.accessDisabled),
  );
  if (!student) throw new Error("Studente non disponibile.");
  const stamp = {
    id: crypto.randomUUID(),
    createdAt: now.toISOString(),
    ...(staff ? { recordedBy: staff } : {}),
  };
  const removable = <T extends { recordedBy?: string }>(
    record: T | undefined,
  ): T => {
    if (!record) throw new Error("Il dato non esiste più. Aggiorna la pagina.");
    if (record.recordedBy && staff === undefined)
      throw new Error(
        "Questo dato è stato inserito dal coach: chiedi al team di modificarlo.",
      );
    return record;
  };
  let next: Partial<CrmStudent>;
  if (command.action === "addMeasurement" || command.action === "addTest") {
    if (command.record.date > today)
      throw new Error("La data non può essere nel futuro.");
  }
  if (command.action === "addMeasurement") {
    const list = student.measurements ?? [];
    if (list.length >= 500)
      throw new Error("Hai raggiunto il numero massimo di misure.");
    next = { measurements: [...list, { ...command.record, ...stamp }] };
  } else if (command.action === "removeMeasurement") {
    const list = student.measurements ?? [];
    const record = removable(list.find((m) => m.id === command.id));
    next = {
      measurements: list.filter((m) => m !== record),
      ...putAside(student, "measurement", [record], now, staff),
    };
  } else if (command.action === "addTest") {
    const list = student.testResults ?? [];
    if (list.length >= 500)
      throw new Error("Hai raggiunto il numero massimo di test.");
    const { notes, ...rest } = command.record;
    next = {
      testResults: [
        ...list,
        { ...rest, ...(notes ? { notes } : {}), ...stamp },
      ],
    };
  } else {
    const list = student.testResults ?? [];
    const record = removable(list.find((t) => t.id === command.id));
    next = {
      testResults: list.filter((t) => t !== record),
      ...putAside(student, "test", [record], now, staff),
    };
  }
  return {
    ...state,
    students: state.students.map((s) =>
      s.id === student.id ? { ...s, ...next } : s,
    ),
  };
}

export interface TrendPoint {
  id: string;
  date: string;
  value: number;
}

/**
 * One measure over time, oldest first: the initial questionnaire is the
 * first point, then every recorded measurement.
 */
export function measurementSeries(
  student: Pick<CrmStudent, "intake" | "measurements">,
  metric: BodyMetric,
): TrendPoint[] {
  const points: TrendPoint[] = [];
  const intake = student.intake;
  const start =
    intake?.status === "submitted"
      ? intake.answers[metric as keyof typeof intake.answers]
      : undefined;
  if (intake?.submittedAt && typeof start === "number")
    points.push({
      id: "questionario",
      date: intake.submittedAt.slice(0, 10),
      value: start,
    });
  for (const m of (student.measurements ?? []).toSorted(
    (a, b) =>
      a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt),
  ))
    if (m[metric] !== undefined)
      points.push({ id: m.id, date: m.date, value: m[metric]! });
  return points.toSorted((a, b) => a.date.localeCompare(b.date));
}

/** Measures with at least one value, in the order of `bodyMetrics`. */
export const recordedMetrics = (
  student: Pick<CrmStudent, "intake" | "measurements">,
) => bodyMetrics.filter((m) => measurementSeries(student, m.key).length > 0);

/** Results of each test, oldest first, with the best and the latest. */
export function testHistory(results: TestResult[]) {
  return fitnessTests.flatMap((test) => {
    const list = results
      .filter((r) => r.test === test.id)
      .toSorted(
        (a, b) =>
          a.date.localeCompare(b.date) ||
          a.createdAt.localeCompare(b.createdAt),
      );
    if (!list.length) return [];
    const best = list.reduce((a, b) =>
      test.better === "higher"
        ? b.value > a.value
          ? b
          : a
        : b.value < a.value
          ? b
          : a,
    );
    return [{ test, results: list, latest: list.at(-1)!, best }];
  });
}

/** «3:25», «1:02:10» from seconds. */
export function formatDuration(seconds: number) {
  const s = Math.round(seconds);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const rest = String(s % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${rest}` : `${m}:${rest}`;
}
/** Seconds from «3:25», «1:02:10» or «45»; undefined when not valid. */
export function parseDuration(text: string): number | undefined {
  const parts = text.trim().replace(/[.,]/g, ":").split(":");
  if (
    !parts.length ||
    parts.length > 3 ||
    parts.some((p) => !/^\d{1,3}$/.test(p))
  )
    return undefined;
  const numbers = parts.map(Number);
  if (numbers.slice(1).some((n) => n >= 60)) return undefined;
  const seconds = numbers.reduce((total, n) => total * 60 + n, 0);
  return seconds > 0 ? seconds : undefined;
}
export function testValueLabel(test: FitnessTest, value: number) {
  return test.unit === "time"
    ? formatDuration(value)
    : test.unit === "m"
      ? `${Math.round(value).toLocaleString("it-IT")} m`
      : `${Math.round(value)} rip.`;
}
export const paceLabel = (secondsPerKm: number) =>
  `${formatDuration(secondsPerKm)}/km`;

/** Riegel: time on another distance from a race result. */
export const riegel = (seconds: number, from: number, to: number) =>
  seconds * (to / from) ** 1.06;

export interface EstimatedPaces {
  /** Test the paces come from. */
  source: { test: string; date: string; result: string };
  vo2max?: number;
  predictions: { label: string; time: string; pace: string }[];
  zones: { name: string; pace: string }[];
}

/**
 * Paces estimated from the most recent running test (Cooper or a timed
 * distance): race predictions with Riegel's formula and training zones from
 * the half-marathon and 5 km paces. A starting point the coach adapts.
 */
export function estimatedPaces(results: TestResult[]): EstimatedPaces | null {
  const running = results
    .filter((r) => fitnessTest(r.test)?.group === "Corsa")
    .toSorted(
      (a, b) =>
        b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt),
    );
  // Several distances recorded on the same day: the closest to 5 km.
  const far = (r: TestResult) =>
    Math.abs(Math.log((fitnessTest(r.test)!.distance ?? r.value) / 5000));
  const latest = running
    .filter((r) => r.date === running[0]!.date)
    .toSorted((a, b) => far(a) - far(b))[0];
  if (!latest) return null;
  const test = fitnessTest(latest.test)!;
  // Cooper: metres in 12 minutes, i.e. a race of that distance in 720 s.
  const [seconds, metres] =
    test.id === "cooper" ? [720, latest.value] : [latest.value, test.distance!];
  if (!(metres > 0 && seconds > 0)) return null;
  const at = (distance: number) => riegel(seconds, metres, distance);
  const pace = (distance: number) => at(distance) / (distance / 1000);
  const half = pace(21097.5);
  const fiveK = pace(5000);
  const tenK = pace(10000);
  return {
    source: {
      test: test.label,
      date: latest.date,
      result: testValueLabel(test, latest.value),
    },
    ...(test.id === "cooper"
      ? { vo2max: Math.round(((latest.value - 504.9) / 44.73) * 10) / 10 }
      : {}),
    predictions: [
      { label: "5 km", time: formatDuration(at(5000)), pace: paceLabel(fiveK) },
      {
        label: "10 km",
        time: formatDuration(at(10000)),
        pace: paceLabel(tenK),
      },
      {
        label: "Mezza maratona",
        time: formatDuration(at(21097.5)),
        pace: paceLabel(half),
      },
      {
        label: "Maratona",
        time: formatDuration(at(42195)),
        pace: paceLabel(pace(42195)),
      },
    ],
    zones: [
      {
        name: "Facile (Z2)",
        pace: `${paceLabel(half + 60)} – ${paceLabel(half + 90)}`,
      },
      {
        name: "Medio",
        pace: `${paceLabel(half + 20)} – ${paceLabel(half + 35)}`,
      },
      { name: "Soglia", pace: paceLabel((tenK + half) / 2) },
      { name: "Ripetute (ritmo 5 km)", pace: paceLabel(fiveK) },
      { name: "Veloce (ritmo 3 km)", pace: paceLabel(pace(3000)) },
    ],
  };
}

/** Results that come from the initial questionnaire: never removed, never stored. */
export const isQuestionnaireResult = (r: Pick<TestResult, "id">) =>
  r.id.startsWith("questionario-");

/**
 * The questionnaire as the first test results: best times on 5, 10 and 21 km,
 * pull-ups and push-ups, on the day it was sent. Together with the recorded
 * tests they give the history and the paces.
 */
export function studentTestResults(
  student: Pick<CrmStudent, "intake" | "testResults">,
): TestResult[] {
  const recorded = student.testResults ?? [];
  const intake = student.intake;
  if (intake?.status !== "submitted" || !intake.submittedAt) return recorded;
  const date = intake.submittedAt.slice(0, 10);
  const a = intake.answers as Record<string, unknown>;
  const time = (v: unknown) =>
    typeof v === "string"
      ? parseDuration(v.replace(/[′'’]/g, ":").replace(/[″"]/g, "").trim())
      : undefined;
  const reps = (v: unknown) => (typeof v === "number" && v > 0 ? v : undefined);
  const from: [FitnessTestId, number | undefined][] = [
    ["run-5k", time(a.best5k)],
    ["run-10k", time(a.best10k)],
    ["run-21k", time(a.best21k)],
    ["pull-up-max", reps(a.pullUps)],
    ["push-up-max", reps(a.pushUps)],
  ];
  return [
    ...from.flatMap(([test, value]) =>
      value
        ? [
            {
              id: `questionario-${test}`,
              test,
              date,
              value,
              createdAt: intake.submittedAt!,
              notes: "Dal questionario iniziale",
            },
          ]
        : [],
    ),
    ...recorded,
  ];
}
