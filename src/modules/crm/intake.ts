import { z } from "zod";
import { validDate, type CrmState, type CrmStudent } from "./model.ts";
import { raceInput, type Race, type RaceInput } from "./cycle-feedback.ts";
import type { MaxRecord } from "./workout-log.ts";
import { minBirthDate, setOwnBirthDate } from "./student-birth-date.ts";
import { hasBirthDate } from "./student-age.ts";

/**
 * Initial questionnaire of the Coaching online, as on the Team Italfit site
 * (questionario percorso personalizzato), filled in the student area. Every
 * answer has its own key: the coach, the profile and the MCP connector read
 * the same fields. Keys never change once in use; labels may.
 */
export type IntakeFieldType =
  "text" | "textarea" | "number" | "choice" | "date" | "phone";
export interface IntakeField {
  key: string;
  label: string;
  hint?: string;
  type: IntakeFieldType;
  required?: boolean;
  unit?: string;
  min?: number;
  max?: number;
  /** Decimals allowed for numbers (default 0). */
  decimals?: number;
  options?: readonly string[];
}
export interface IntakeSection {
  id: string;
  title: string;
  description: string;
  fields: IntakeField[];
}

const reps = ["1", "3", "5"] as const;
const cm = (key: string, label: string): IntakeField => ({
  key,
  label,
  type: "number",
  unit: "cm",
  min: 10,
  max: 250,
  decimals: 1,
});
/** The three lifts asked on the site, saved also as the student's maxes. */
export const intakeLifts = [
  { key: "squat", exercise: "Back Squat", label: "Squat" },
  { key: "bench", exercise: "Panca piana", label: "Panca piana" },
  { key: "deadlift", exercise: "Stacco da terra", label: "Stacco da terra" },
] as const;

export const intakeSections: IntakeSection[] = [
  {
    id: "persona",
    title: "Su di te",
    description: "Partiamo dalle basi, per conoscerti meglio.",
    fields: [
      { key: "phone", label: "Telefono", type: "phone", required: true },
      {
        key: "birthDate",
        label: "Data di nascita",
        type: "date",
        required: true,
      },
      { key: "city", label: "Dove vivi?", type: "text", required: true },
      {
        key: "job",
        label: "Qual è il tuo lavoro o il tuo percorso di studi?",
        type: "text",
        required: true,
      },
    ],
  },
  {
    id: "corpo",
    title: "Misure e foto",
    description:
      "Servono a misurare i tuoi progressi nel tempo. Circonferenze e foto sono facoltative.",
    fields: [
      {
        key: "weightKg",
        label: "Peso",
        type: "number",
        unit: "kg",
        min: 25,
        max: 300,
        decimals: 1,
        required: true,
      },
      {
        key: "heightCm",
        label: "Altezza",
        type: "number",
        unit: "cm",
        min: 100,
        max: 250,
        required: true,
      },
      cm("armCm", "Braccio"),
      cm("waistCm", "Vita"),
      cm("thighCm", "Coscia"),
      cm("chestCm", "Petto"),
    ],
  },
  {
    id: "routine",
    title: "Tempo e routine",
    description:
      "Il piano deve stare dentro la tua settimana, non il contrario.",
    fields: [
      {
        key: "weeklyTime",
        label: "Quanti giorni e quanto tempo hai per allenarti ogni settimana?",
        hint: "Es. 3 giorni da un’ora, dalle 18 alle 19; tutti i giorni 30 minuti in pausa pranzo.",
        type: "textarea",
        required: true,
      },
      {
        key: "preferredTime",
        label: "In quali momenti della giornata preferisci allenarti?",
        hint: "Mattina, pausa pranzo, sera…",
        type: "text",
      },
      {
        key: "workSchedule",
        label: "Che orari di lavoro o di studio hai?",
        hint: "Orari fissi, turni, smart working…",
        type: "textarea",
      },
      {
        key: "typicalDay",
        label: "Descrivi la tua giornata tipo",
        hint: "Mi sveglio alle…, esco alle…",
        type: "textarea",
      },
      {
        key: "hobbies",
        label: "Hai altre passioni o hobby che occupano tempo nella settimana?",
        type: "text",
      },
    ],
  },
  {
    id: "salute",
    title: "Alimentazione e salute",
    description: "Per costruire un piano sicuro e sostenibile.",
    fields: [
      {
        key: "mealsPerDay",
        label: "Quanti pasti fai al giorno?",
        type: "text",
        required: true,
      },
      {
        key: "nutritionPlan",
        label:
          "Segui un piano alimentare? Ti piacerebbe un supporto su questo?",
        type: "textarea",
        required: true,
      },
      {
        key: "supplements",
        label: "Prendi integratori? Se sì, quali?",
        type: "text",
        required: true,
      },
      {
        key: "healthConditions",
        label: "Hai patologie rilevanti?",
        hint: "Asma, ipertensione o altre condizioni da conoscere.",
        type: "textarea",
      },
      {
        key: "injuries",
        label: "Hai avuto infortuni rilevanti? Se sì, quali e quando?",
        type: "textarea",
        required: true,
      },
      {
        key: "traumas",
        label: "Traumi subiti",
        hint: "Ad esempio all’apparato muscolo-scheletrico.",
        type: "textarea",
      },
      {
        key: "otherLimits",
        label: "Altri limiti fisici o condizioni da segnalare?",
        type: "textarea",
        required: true,
      },
    ],
  },
  {
    id: "esperienza",
    title: "La tua esperienza",
    description: "Da dove partiamo e con cosa ti alleni.",
    fields: [
      {
        key: "currentActivity",
        label: "Che attività fisica fai adesso?",
        hint: "Palestra, corsa, sport… con qualche dettaglio.",
        type: "textarea",
      },
      {
        key: "trainingFrequency",
        label: "Con quale frequenza ti alleni?",
        type: "text",
        required: true,
      },
      {
        key: "trainingSince",
        label: "Da quanto tempo ti alleni con costanza?",
        type: "text",
        required: true,
      },
      {
        key: "favoriteTraining",
        label: "Qual è il tuo allenamento preferito?",
        hint: "Pesi, circuiti, corsa, tutti…",
        type: "text",
      },
      {
        key: "trainingPlace",
        label: "Dove ti alleni di solito?",
        hint: "Casa, palestra, parco…",
        type: "text",
      },
      {
        key: "equipment",
        label: "Che attrezzatura hai a disposizione?",
        hint: "Indica kg e quantità: due manubri da 10 kg, kettlebell, corda, bike, elastici, TRX, palestra completa…",
        type: "textarea",
      },
      {
        key: "previousCoaching",
        label:
          "Hai già seguito altri programmi online o un coach? Se sì, come ti sei trovato/a?",
        type: "textarea",
        required: true,
      },
      {
        key: "negativeExperiences",
        label:
          "Hai avuto esperienze negative con altri coach o programmi? Cosa non ti è piaciuto?",
        type: "textarea",
        required: true,
      },
    ],
  },
  {
    id: "obiettivi",
    title: "Obiettivi e motivazione",
    description: "Cosa vuoi ottenere e cosa ti aiuta ad arrivarci.",
    fields: [
      {
        key: "mainGoal",
        label: "Obiettivo principale",
        hint: "Fisico e/o nuove abitudini.",
        type: "textarea",
        required: true,
      },
      {
        key: "secondaryGoals",
        label: "Obiettivi secondari",
        hint: "Più energia, postura migliore, meno stress…",
        type: "textarea",
        required: true,
      },
      {
        key: "goalTimeframe",
        label: "In quanto tempo vorresti raggiungerli?",
        type: "text",
        required: true,
      },
      {
        key: "motivation",
        label: "Cosa ti motiva ad allenarti?",
        type: "textarea",
        required: true,
      },
      {
        key: "obstacles",
        label: "Cosa ti fa perdere costanza?",
        hint: "Tempo, stanchezza, motivazione, risultati…",
        type: "textarea",
      },
      {
        key: "keepGoing",
        label: "Cosa ti aiuta a non mollare nei momenti difficili?",
        type: "textarea",
        required: true,
      },
      {
        key: "worries",
        label:
          "C’è qualcosa che ti mette ansia o ti blocca nell’iniziare un percorso strutturato?",
        type: "textarea",
        required: true,
      },
    ],
  },
  {
    id: "gare",
    title: "Gare",
    description:
      "Le gare che hai in programma finiscono nel tuo calendario, con un promemoria quando si avvicinano.",
    fields: [
      {
        key: "pastRaces",
        label:
          "Hai già fatto gare di corsa o Hyrox? Se sì, quali sono i tuoi migliori risultati?",
        type: "textarea",
      },
      {
        key: "best5k",
        label: "Miglior tempo sui 5 km",
        hint: "Es. 24:30",
        type: "text",
      },
      {
        key: "best10k",
        label: "Miglior tempo sui 10 km",
        hint: "Es. 52:10",
        type: "text",
      },
      {
        key: "best21k",
        label: "Miglior tempo sulla mezza maratona",
        hint: "Es. 1:55:00",
        type: "text",
      },
      {
        key: "otherCompetitions",
        label: "Altre competizioni sportive",
        type: "text",
      },
      {
        key: "raceTimeGoal",
        label: "Obiettivo di tempo nella prossima gara",
        hint: "Specifica se Hyrox o la distanza di corsa.",
        type: "text",
      },
      {
        key: "racePreparation",
        label: "Come ti sei preparato/a per le gare precedenti?",
        type: "textarea",
      },
      {
        key: "raceObstacles",
        label: "Quali difficoltà hai avuto in gara?",
        type: "textarea",
      },
    ],
  },
  {
    id: "forza",
    title: "Forza",
    description:
      "Se conosci i tuoi massimali, il coach può calcolare i carichi per te. Lascia vuoto quello che non sai.",
    fields: [
      ...intakeLifts.flatMap(({ key, label }): IntakeField[] => [
        {
          key: `${key}Kg`,
          label: `${label}: carico`,
          type: "number",
          unit: "kg",
          min: 1,
          max: 500,
          decimals: 1,
        },
        {
          key: `${key}Reps`,
          label: `${label}: ripetizioni`,
          type: "choice",
          options: reps,
        },
      ]),
      {
        key: "pullUps",
        label: "Trazioni: massimo di ripetizioni",
        type: "number",
        min: 0,
        max: 100,
      },
      {
        key: "pushUps",
        label: "Piegamenti: massimo di ripetizioni",
        type: "number",
        min: 0,
        max: 300,
      },
      {
        key: "averageLoads",
        label:
          "Se non conosci i massimali: che carichi usi di solito, per quante serie e ripetizioni?",
        type: "textarea",
      },
      {
        key: "strengthTracking",
        label:
          "Ti interessa monitorare i progressi di forza in modo strutturato?",
        type: "choice",
        options: ["Sì", "No", "Non so"],
      },
    ],
  },
  {
    id: "note",
    title: "Ultime cose",
    description: "Ci siamo quasi.",
    fields: [
      {
        key: "groupEvents",
        label:
          "Ti piacerebbe partecipare a eventi o allenamenti di gruppo del Team Italfit?",
        type: "choice",
        options: ["Sì", "No", "Forse"],
      },
      {
        key: "anythingElse",
        label: "C’è altro che vorresti dirci per aiutarti al meglio?",
        type: "textarea",
      },
    ],
  },
];
export const intakeFields = intakeSections.flatMap((s) => s.fields);
export const intakeField = (key: string) =>
  intakeFields.find((f) => f.key === key);

const textMax = { text: 300, textarea: 2000, phone: 30 } as const;
function fieldSchema(field: IntakeField) {
  switch (field.type) {
    case "number": {
      const step = 10 ** (field.decimals ?? 0);
      return z
        .number()
        .min(field.min ?? 0)
        .max(field.max ?? 10_000)
        .refine(
          (n) => Math.abs(Math.round(n * step) - n * step) < 1e-6,
          "Numero non valido.",
        );
    }
    case "choice":
      return z.enum(field.options as [string, ...string[]]);
    case "date":
      return z.string().refine(validDate, "Data non valida.");
    case "phone":
      return z
        .string()
        .trim()
        .max(textMax.phone)
        .regex(/^\+?[\d\s().-]{6,}$/, "Numero di telefono non valido.");
    default:
      return z.string().trim().max(textMax[field.type]);
  }
}
/** Only known keys, each with its own type; every answer may be missing in a draft. */
export const intakeAnswers = z
  .object(
    Object.fromEntries(
      intakeFields.map((f) => [f.key, fieldSchema(f).optional()]),
    ),
  )
  .strict();
export type IntakeAnswers = Record<string, string | number | undefined>;

export const maxIntakePhotos = 4;
export const intakePhoto = z.object({
  id: z.uuid(),
  path: z.string().regex(/^[\w-]+\/intake-[0-9a-f-]+\.(jpg|webp)$/),
  width: z.number().int().min(1).max(4096),
  height: z.number().int().min(1).max(4096),
  uploadedAt: z.iso.datetime({ offset: true }),
});
export type IntakePhoto = z.infer<typeof intakePhoto>;

export const intake = z.object({
  status: z.enum(["draft", "submitted"]),
  answers: intakeAnswers,
  /** Races the student wants to prepare; added to their calendar on sending. */
  races: z.array(raceInput).max(10),
  photos: z.array(intakePhoto).max(maxIntakePhotos),
  startedAt: z.iso.datetime({ offset: true }),
  updatedAt: z.iso.datetime({ offset: true }),
  submittedAt: z.iso.datetime({ offset: true }).optional(),
});
export type Intake = z.infer<typeof intake>;

export const intakeCommand = z.object({
  answers: intakeAnswers,
  races: z.array(raceInput).max(10),
  /** Sends the questionnaire: required answers and the privacy consent are checked. */
  submit: z.boolean(),
  privacy: z.boolean().optional(),
});
export type IntakeCommand = z.infer<typeof intakeCommand>;

const filled = (value: unknown) =>
  value !== undefined && !(typeof value === "string" && value.trim() === "");
/** Required questions still without an answer. */
export function missingIntakeFields(answers: IntakeAnswers) {
  return intakeFields.filter((f) => f.required && !filled(answers[f.key]));
}
/** Answers without empty strings, so a draft stays small. */
export function cleanAnswers(answers: IntakeAnswers): IntakeAnswers {
  return Object.fromEntries(
    Object.entries(answers).flatMap(([key, value]) =>
      filled(value)
        ? [[key, typeof value === "string" ? value.trim() : value]]
        : [],
    ),
  );
}

/** Whether the questionnaire should be offered: Coaching online clients only. */
export const intakeExpected = (services: {
  plans: boolean;
  coaching?: boolean;
}) => services.coaching ?? services.plans;

/**
 * The student saves a draft or sends the questionnaire. Sending also stores
 * the structured answers where the CRM already keeps them: maxes, races,
 * phone and birth date. Once sent, changes go through the coach.
 */
export function applyIntake(
  state: CrmState,
  studentId: string,
  command: IntakeCommand,
  today: string,
  now = new Date(),
): CrmState {
  const student = state.students.find(
    (s) => s.id === studentId && !s.archived && !s.accessDisabled,
  );
  if (!student) throw new Error("Studente non disponibile.");
  const current = student.intake;
  if (current?.status === "submitted")
    throw new Error(
      "Il questionario è già stato inviato: per cambiare qualcosa scrivi al coach in chat.",
    );
  const answers = cleanAnswers(command.answers);
  const races = command.races.map((r) => ({
    ...r,
    name: r.name.trim(),
    location: r.location.trim(),
  }));
  if (races.some((r) => r.date < today))
    throw new Error("Inserisci solo gare con una data futura.");
  const stamp = now.toISOString();
  const next: Intake = {
    status: command.submit ? "submitted" : "draft",
    answers,
    races,
    photos: current?.photos ?? [],
    startedAt: current?.startedAt ?? stamp,
    updatedAt: stamp,
  };
  let updated: CrmStudent = { ...student, intake: next };
  if (command.submit) {
    const missing = missingIntakeFields(answers);
    if (missing.length)
      throw new Error(
        `Rispondi anche a: ${missing.map((f) => f.label).join("; ")}.`,
      );
    if (!command.privacy)
      throw new Error("Conferma di aver letto l’informativa sulla privacy.");
    const birthDate = String(answers.birthDate);
    if (birthDate < minBirthDate || birthDate > today)
      throw new Error("Inserisci una data di nascita valida.");
    next.submittedAt = stamp;
    updated = {
      ...updated,
      phone: String(answers.phone),
      maxes: [...(student.maxes ?? []), ...intakeMaxes(answers, today, now)],
      races: [
        ...(student.races ?? []),
        ...races.map((r): Race => ({
          ...r,
          ...(r.notes?.trim() ? { notes: r.notes.trim() } : {}),
          id: crypto.randomUUID(),
          createdAt: stamp,
        })),
      ].slice(-300),
    };
  }
  const result: CrmState = {
    ...state,
    students: state.students.map((s) => (s.id === studentId ? updated : s)),
  };
  // The birth date lives in the CRM property the ages are computed from.
  return command.submit && hasBirthDate(state.properties)
    ? setOwnBirthDate(result, studentId, String(answers.birthDate), today)
    : result;
}

/** Maxes declared in the questionnaire, dated the day it is sent. */
export function intakeMaxes(
  answers: IntakeAnswers,
  today: string,
  now: Date,
): MaxRecord[] {
  return intakeLifts.flatMap(({ key, exercise }) => {
    const kg = answers[`${key}Kg`];
    if (typeof kg !== "number" || kg <= 0) return [];
    const reps = Number(answers[`${key}Reps`] ?? 1) as 1 | 3 | 5;
    return [
      {
        id: crypto.randomUUID(),
        exercise,
        reps,
        kg,
        date: today,
        createdAt: now.toISOString(),
      },
    ];
  });
}

/** Answer as text, with its unit, for the profile, the history and the connector. */
export function intakeAnswerText(field: IntakeField, value: unknown) {
  if (!filled(value)) return "";
  if (field.type === "number")
    return `${String(value).replace(".", ",")}${field.unit ? ` ${field.unit}` : ""}`;
  if (field.key.endsWith("Reps")) return `${String(value)}RM`;
  return String(value);
}

export type { RaceInput };

/** Answers as the strings of the form inputs (decimal comma for numbers). */
export function intakeInputValues(answers: IntakeAnswers | undefined) {
  return Object.fromEntries(
    Object.entries(answers ?? {}).map(([key, value]) => [
      key,
      typeof value === "number"
        ? String(value).replace(".", ",")
        : String(value ?? ""),
    ]),
  ) as Record<string, string>;
}

/**
 * Reads the form inputs as answers. `required` lists the questions that must
 * be answered now (a step being left); other empty answers stay out.
 */
export function parseIntakeValues(
  values: Record<string, string>,
  required: IntakeField[] = [],
) {
  const answers: IntakeAnswers = {};
  const errors: Record<string, string> = {};
  for (const field of intakeFields) {
    const raw = (values[field.key] ?? "").trim();
    if (!raw) {
      if (required.includes(field))
        errors[field.key] = "Risposta obbligatoria.";
      continue;
    }
    const value = field.type === "number" ? Number(raw.replace(",", ".")) : raw;
    const result = fieldSchema(field).safeParse(value);
    if (result.success) answers[field.key] = result.data;
    else
      errors[field.key] =
        field.type === "number"
          ? `Inserisci un numero da ${field.min ?? 0} a ${field.max ?? 10_000}${field.unit ? ` ${field.unit}` : ""}.`
          : (result.error.issues[0]?.message ?? "Risposta non valida.");
  }
  return { answers, errors };
}
