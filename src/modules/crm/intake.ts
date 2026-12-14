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
  "text" | "textarea" | "number" | "choice" | "date" | "phone" | "duration";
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
  /** Durations: hours offered in the picker (e.g. 1 for the 5 km). */
  maxHours?: number;
  /**
   * Answers saved as free text before the field became structured (14 December
   * 2026): stored questionnaires may still hold text, the form no longer.
   */
  legacyText?: boolean;
}
export interface IntakeSection {
  id: string;
  title: string;
  description: string;
  fields: IntakeField[];
}

const reps = ["1", "3", "5"] as const;

/** Dialling codes offered next to the phone number; Italy first. */
export const phonePrefixes = [
  { code: "+39", country: "Italia", flag: "🇮🇹" },
  { code: "+41", country: "Svizzera", flag: "🇨🇭" },
  { code: "+378", country: "San Marino", flag: "🇸🇲" },
  { code: "+33", country: "Francia", flag: "🇫🇷" },
  { code: "+49", country: "Germania", flag: "🇩🇪" },
  { code: "+43", country: "Austria", flag: "🇦🇹" },
  { code: "+34", country: "Spagna", flag: "🇪🇸" },
  { code: "+351", country: "Portogallo", flag: "🇵🇹" },
  { code: "+44", country: "Regno Unito", flag: "🇬🇧" },
  { code: "+353", country: "Irlanda", flag: "🇮🇪" },
  { code: "+32", country: "Belgio", flag: "🇧🇪" },
  { code: "+31", country: "Paesi Bassi", flag: "🇳🇱" },
  { code: "+352", country: "Lussemburgo", flag: "🇱🇺" },
  { code: "+377", country: "Monaco", flag: "🇲🇨" },
  { code: "+356", country: "Malta", flag: "🇲🇹" },
  { code: "+30", country: "Grecia", flag: "🇬🇷" },
  { code: "+385", country: "Croazia", flag: "🇭🇷" },
  { code: "+386", country: "Slovenia", flag: "🇸🇮" },
  { code: "+355", country: "Albania", flag: "🇦🇱" },
  { code: "+40", country: "Romania", flag: "🇷🇴" },
  { code: "+48", country: "Polonia", flag: "🇵🇱" },
  { code: "+1", country: "Stati Uniti e Canada", flag: "🇺🇸" },
  { code: "+55", country: "Brasile", flag: "🇧🇷" },
  { code: "+54", country: "Argentina", flag: "🇦🇷" },
  { code: "+971", country: "Emirati Arabi", flag: "🇦🇪" },
  { code: "+61", country: "Australia", flag: "🇦🇺" },
] as const;
export const defaultPhonePrefix = "+39";

/**
 * A phone split into dialling code and number: «+39 333 1234567» →
 * {prefix: "+39", number: "333 1234567"}. Without a known code: Italy.
 */
export function splitPhone(phone: string) {
  const text = phone.trim();
  const compact = text.replace(/^00/, "+").replace(/^\+\s+/, "+");
  if (compact.startsWith("+")) {
    const found = phonePrefixes
      .map((p) => p.code)
      .toSorted((a, b) => b.length - a.length)
      .find((code) => compact.startsWith(code));
    if (found)
      return {
        prefix: found,
        number: compact.slice(found.length).replace(/^[\s.-]+/, ""),
      };
  }
  return { prefix: defaultPhonePrefix, number: text };
}
/** «+39» and «333 1234567» → «+39 333 1234567»; empty without a number. */
export const joinPhone = (prefix: string, number: string) =>
  number.trim() ? `${prefix} ${number.trim()}` : "";

/** Seconds of «26:30» or «1:55:13»; undefined when not a duration. */
export function durationSeconds(text: string) {
  const parts = text.trim().split(":");
  if (parts.length < 2 || parts.length > 3) return undefined;
  if (parts.some((p, i) => !(i ? /^\d{2}$/ : /^\d{1,2}$/).test(p)))
    return undefined;
  const numbers = parts.map(Number);
  if (numbers.slice(1).some((n) => n >= 60)) return undefined;
  const seconds = numbers.reduce((total, n) => total * 60 + n, 0);
  return seconds > 0 ? seconds : undefined;
}
/** «1:05:30» from hours, minutes and seconds; «26:30» under an hour. */
export function formatIntakeDuration(seconds: number) {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = String(seconds % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${s}` : `${m}:${s}`;
}
/** How long the student has been training with constancy. */
export const trainingSinceOptions = [
  "Meno di 6 mesi",
  "Da 6 mesi a 1 anno",
  "Da 1 a 2 anni",
  "Da 2 a 5 anni",
  "Più di 5 anni",
] as const;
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
      {
        key: "phone",
        label: "Telefono",
        hint: "Scegli il prefisso del paese e scrivi il numero.",
        type: "phone",
        required: true,
      },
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
        hint: "Contando anche gli spuntini.",
        type: "number",
        unit: "pasti",
        min: 1,
        max: 10,
        required: true,
        legacyText: true,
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
        label: "Quante volte ti alleni a settimana?",
        hint: "In media, contando tutte le attività.",
        type: "number",
        unit: "volte",
        min: 0,
        max: 14,
        required: true,
        legacyText: true,
      },
      {
        key: "trainingSince",
        label: "Da quanto tempo ti alleni con costanza?",
        type: "choice",
        options: trainingSinceOptions,
        required: true,
        legacyText: true,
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
        type: "duration",
        maxHours: 1,
        legacyText: true,
      },
      {
        key: "best10k",
        label: "Miglior tempo sui 10 km",
        type: "duration",
        maxHours: 2,
        legacyText: true,
      },
      {
        key: "best21k",
        label: "Miglior tempo sulla mezza maratona",
        type: "duration",
        maxHours: 4,
        legacyText: true,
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
function fieldSchema(field: IntakeField): z.ZodType<string | number> {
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
      return z.enum(field.options as [string, ...string[]], {
        error: "Scegli una delle risposte.",
      });
    case "date":
      return z.string().refine(validDate, "Data non valida.");
    case "duration":
      return z.string().refine((text) => {
        const seconds = durationSeconds(text);
        return (
          seconds !== undefined && seconds < ((field.maxHours ?? 9) + 1) * 3600
        );
      }, "Tempo non valido.");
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
/**
 * Stored answers: as the form, but questionnaires sent before a question
 * became a number, a choice or a time keep the text as it was written.
 */
const storedIntakeAnswers = z
  .object(
    Object.fromEntries(
      intakeFields.map((f) => [
        f.key,
        (f.legacyText
          ? z.union([fieldSchema(f), z.string().trim().max(textMax.textarea)])
          : fieldSchema(f)
        ).optional(),
      ]),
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
  answers: storedIntakeAnswers,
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
  // An old free-text answer, not converted yet, reads as written.
  if (field.type === "number" && typeof value === "number")
    return `${String(value).replace(".", ",")}${field.unit ? ` ${field.unit}` : ""}`;
  if (field.key.endsWith("Reps")) return `${String(value)}RM`;
  return String(value);
}

export type { RaceInput };

/** Answers as the strings of the form inputs (decimal comma for numbers). */
export function intakeInputValues(answers: IntakeAnswers | undefined) {
  return Object.fromEntries(
    Object.entries(answers ?? {}).flatMap(([key, value]) => {
      const field = intakeFields.find((f) => f.key === key);
      // An old free-text answer to a question that is now a number, a choice
      // or a time: the form asks it again instead of blocking the draft.
      if (field?.legacyText && !fieldSchema(field).safeParse(value).success)
        return [];
      return [
        [
          key,
          typeof value === "number"
            ? String(value).replace(".", ",")
            : String(value ?? ""),
        ],
      ];
    }),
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
    const value =
      field.type === "number"
        ? /^\d+(?:[.,]\d+)?$/.test(raw)
          ? Number(raw.replace(",", "."))
          : Number.NaN
        : raw;
    const result = fieldSchema(field).safeParse(value);
    const phoneDigits =
      field.type === "phone" ? splitPhone(raw).number.replace(/\D/g, "") : "";
    if (
      field.type === "phone" &&
      (!raw.startsWith("+") ||
        phoneDigits.length < 6 ||
        phoneDigits.length > 15)
    )
      errors[field.key] = "Scegli il prefisso e scrivi un numero valido.";
    else if (result.success) answers[field.key] = result.data;
    else
      errors[field.key] =
        field.type === "number"
          ? `Inserisci un numero da ${field.min ?? 0} a ${field.max ?? 10_000}${field.unit ? ` ${field.unit}` : ""}.`
          : field.type === "duration"
            ? "Scegli un tempo valido."
            : (result.error.issues[0]?.message ?? "Risposta non valida.");
  }
  return { answers, errors };
}
