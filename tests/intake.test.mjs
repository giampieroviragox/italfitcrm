import assert from "node:assert/strict";
import test from "node:test";
import {
  applyIntake,
  intakeCommand,
  intakeFields,
  intake,
  intakeAnswerText,
  intakeField,
  intakeInputValues,
  joinPhone,
  missingIntakeFields,
  parseIntakeValues,
  splitPhone,
} from "../src/modules/crm/intake.ts";
import { isCrmState } from "../src/modules/crm/schema.ts";
import { prepareTransition } from "../src/modules/crm/transition.ts";
import {
  parseStudentPortalData,
  studentProjection,
} from "../src/modules/crm/student-portal-model.ts";
import { validateStaffUpdate } from "../src/modules/crm/server/validation.ts";
import { mutationState } from "../src/modules/crm/mutation.ts";
import { mcpStudentIntake, mcpStudents } from "../src/modules/crm/mcp-plans.ts";
import { birthDatePropertyId } from "../src/modules/crm/student-age.ts";

const today = "2026-12-10";
const state = (birthDate = true) => ({
  version: 1,
  students: [
    {
      id: "s",
      firstName: "Giampiero",
      lastName: "Test",
      email: "s@example.com",
      tierId: "online",
      status: "active",
      joinedAt: "2026-12-01",
      coach: "",
      properties: {},
    },
  ],
  tiers: [
    {
      id: "online",
      name: "Coaching online",
      description: "",
      archived: false,
      entitlements: {
        plans: true,
        coaching: true,
        lessons: false,
        monthlyBookingLimit: null,
      },
    },
  ],
  properties: birthDate
    ? [
        {
          id: birthDatePropertyId,
          name: "Data di nascita",
          type: "date",
          description: "",
          group: "Anagrafica",
          required: false,
          options: [],
          archived: false,
        },
      ]
    : [],
  admins: [
    {
      id: "owner",
      name: "Giorgio",
      email: "g@example.com",
      role: "owner",
      status: "active",
    },
  ],
});
/** Every required answer, plus a few optional ones. */
const complete = (extra = {}) => ({
  ...Object.fromEntries(
    intakeFields
      .filter((f) => f.required)
      .map((f) => [
        f.key,
        f.type === "number"
          ? Math.min(70, f.max ?? 70)
          : f.type === "date"
            ? "1990-05-04"
            : f.type === "choice"
              ? f.options[0]
              : "Sì",
      ]),
  ),
  phone: "+39 333 123 4567",
  heightCm: 178,
  weightKg: 72.5,
  waistCm: 81,
  squatKg: 100,
  squatReps: "3",
  benchKg: 80,
  mainGoal: "Correre la mezza sotto 1:45",
  ...extra,
});
const race = {
  name: "Mezza di Milano",
  date: "2027-03-21",
  location: "Milano",
};
const command = (extra = {}) =>
  intakeCommand.parse({
    answers: complete(),
    races: [race],
    submit: false,
    ...extra,
  });
const now = new Date("2026-12-10T09:00:00.000Z");

test("la bozza si salva anche incompleta e accetta solo i campi previsti", () => {
  const draft = applyIntake(
    state(),
    "s",
    intakeCommand.parse({
      answers: { city: " Monza " },
      races: [],
      submit: false,
    }),
    today,
    now,
  );
  const intake = draft.students[0].intake;
  assert.equal(intake.status, "draft");
  assert.deepEqual(intake.answers, { city: "Monza" });
  assert.equal(intake.startedAt, now.toISOString());
  assert.ok(isCrmState(draft));
  assert.equal(
    intakeCommand.safeParse({ answers: { foo: "x" }, races: [], submit: false })
      .success,
    false,
  );
  assert.equal(
    intakeCommand.safeParse({
      answers: { weightKg: 900 },
      races: [],
      submit: false,
    }).success,
    false,
  );
  assert.equal(
    intakeCommand.safeParse({
      answers: { squatReps: "2" },
      races: [],
      submit: false,
    }).success,
    false,
  );
});

test("l’invio richiede le risposte obbligatorie e la privacy", () => {
  assert.throws(
    () =>
      applyIntake(
        state(),
        "s",
        command({ answers: { city: "Monza" }, submit: true, privacy: true }),
        today,
        now,
      ),
    /Rispondi anche a: Telefono/,
  );
  assert.throws(
    () => applyIntake(state(), "s", command({ submit: true }), today, now),
    /privacy/,
  );
  assert.throws(
    () =>
      applyIntake(
        state(),
        "s",
        command({
          submit: true,
          privacy: true,
          races: [{ ...race, date: "2026-12-01" }],
        }),
        today,
        now,
      ),
    /data futura/,
  );
  assert.equal(missingIntakeFields(complete()).length, 0);
});

test("all’invio massimali, gare, telefono e data di nascita vanno nella scheda", () => {
  const sent = applyIntake(
    state(),
    "s",
    command({ submit: true, privacy: true }),
    today,
    now,
  );
  const student = sent.students[0];
  assert.equal(student.intake.status, "submitted");
  assert.equal(student.intake.submittedAt, now.toISOString());
  assert.equal(student.phone, "+39 333 123 4567");
  assert.equal(student.properties[birthDatePropertyId], "1990-05-04");
  assert.deepEqual(
    student.maxes.map((m) => [m.exercise, m.reps, m.kg, m.date]),
    [
      ["Back Squat", 3, 100, today],
      ["Panca piana", 1, 80, today],
    ],
  );
  assert.deepEqual(
    student.races.map((r) => [r.name, r.date]),
    [["Mezza di Milano", "2027-03-21"]],
  );
  assert.ok(isCrmState(sent));
  // Once sent, changes go through the coach.
  assert.throws(
    () => applyIntake(sent, "s", command({ submit: false }), today, now),
    /già stato inviato/,
  );
  // Without the birth date property the answer stays in the questionnaire.
  const plain = applyIntake(
    state(false),
    "s",
    command({ submit: true, privacy: true }),
    today,
    now,
  );
  assert.equal(plain.students[0].properties[birthDatePropertyId], undefined);
  assert.equal(plain.students[0].intake.answers.birthDate, "1990-05-04");
});

test("il questionario si scrive solo dallo studente e resta nella sua area", () => {
  const sent = applyIntake(
    state(),
    "s",
    command({ submit: true, privacy: true }),
    today,
    now,
  );
  const payload = structuredClone(sent);
  payload.students[0].intake.answers.mainGoal = "Cambiato dal team";
  const edited = validateStaffUpdate(sent, payload, {
    role: "owner",
    record_id: "owner",
  });
  assert.deepEqual(edited.students[0].intake, sent.students[0].intake);
  assert.equal(mutationState(sent, sent).students[0].intake, undefined);
  const own = studentProjection(sent, "s");
  assert.equal(own.intake.status, "submitted");
  assert.deepEqual(parseStudentPortalData(own), own);
});

test("lo storico registra l’invio, non le bozze", () => {
  const actor = { id: "s", name: "Giampiero Test" };
  const before = state();
  const draft = applyIntake(before, "s", command(), today, now);
  const drafted = prepareTransition(before, draft, actor);
  assert.equal(
    (drafted.students[0].history ?? []).some((h) =>
      /Questionario iniziale/.test(h.text),
    ),
    false,
  );
  const sent = prepareTransition(
    drafted,
    applyIntake(
      drafted,
      "s",
      command({ submit: true, privacy: true }),
      today,
      now,
    ),
    actor,
  );
  const entry = sent.students[0].history.find(
    (h) => h.text === "Questionario iniziale inviato",
  );
  assert.ok(entry);
  assert.ok(entry.details.includes("Peso: 72,5 kg"));
});

test("i campi del modulo diventano risposte tipizzate", () => {
  const { answers, errors } = parseIntakeValues(
    { weightKg: "72,5", heightCm: "abc", city: "  ", squatReps: "5" },
    intakeFields.filter((f) => f.key === "city"),
  );
  assert.deepEqual(answers, { weightKg: 72.5, squatReps: "5" });
  assert.match(errors.heightCm, /da 100 a 250 cm/);
  assert.equal(errors.city, "Risposta obbligatoria.");
  assert.deepEqual(intakeInputValues({ weightKg: 72.5, city: "Monza" }), {
    weightKg: "72,5",
    city: "Monza",
  });
});

test("il connettore legge il questionario senza contatti", () => {
  const draft = applyIntake(state(), "s", command(), today, now);
  assert.equal(
    mcpStudents(state()).studenti[0].questionarioIniziale,
    "assente",
  );
  assert.equal(mcpStudents(draft).studenti[0].questionarioIniziale, "bozza");
  assert.equal(mcpStudentIntake(state(), "s").trovato, false);
  const sent = applyIntake(
    state(),
    "s",
    command({ submit: true, privacy: true }),
    today,
    now,
  );
  const result = mcpStudentIntake(sent, "s");
  assert.equal(result.trovato, true);
  assert.equal(result.stato, "inviato");
  const persona = result.sezioni.find((s) => s.titolo === "Su di te");
  assert.equal(persona.risposte.Telefono, undefined);
  assert.equal(persona.risposte["Data di nascita"], undefined);
  assert.match(persona.risposte["Età"], /^\d+ anni$/);
  const forza = result.sezioni.find((s) => s.titolo === "Forza");
  assert.equal(forza.risposte["Squat: carico"], "100 kg");
  assert.equal(forza.risposte["Squat: ripetizioni"], "3RM");
  assert.deepEqual(result.gareIndicate, [race]);
});

test("il telefono ha il prefisso del paese", () => {
  assert.deepEqual(splitPhone("+39 333 1234567"), {
    prefix: "+39",
    number: "333 1234567",
  });
  assert.deepEqual(splitPhone("+ 41 79 123 45 67"), {
    prefix: "+41",
    number: "79 123 45 67",
  });
  assert.deepEqual(splitPhone("+3783331234"), {
    prefix: "+378",
    number: "3331234",
  });
  assert.deepEqual(splitPhone("3331234567"), {
    prefix: "+39",
    number: "3331234567",
  });
  assert.equal(joinPhone("+44", " 7700 900123 "), "+44 7700 900123");
  assert.equal(joinPhone("+44", ""), "");
  const phone = (value) =>
    parseIntakeValues({ phone: value }, [intakeField("phone")]);
  assert.equal(phone("+39 333 1234567").answers.phone, "+39 333 1234567");
  assert.match(phone("333 1234567").errors.phone, /prefisso/);
  assert.match(phone("+39 12").errors.phone, /prefisso/);
});

test("pasti e allenamenti sono numeri, i tempi si scelgono", () => {
  const { answers, errors } = parseIntakeValues({
    mealsPerDay: "5",
    trainingFrequency: "4/5",
    trainingSince: "Da 2 a 5 anni",
    best5k: "26:30",
    best10k: "1:05:30",
    best21k: "5:10:00",
  });
  assert.equal(answers.mealsPerDay, 5);
  assert.equal(answers.trainingSince, "Da 2 a 5 anni");
  assert.equal(answers.best5k, "26:30");
  assert.equal(answers.best10k, "1:05:30");
  assert.match(errors.trainingFrequency, /da 0 a 14 volte/);
  assert.match(errors.best21k, /tempo valido/);
  assert.match(
    parseIntakeValues({ mealsPerDay: "3 più spuntini" }).errors.mealsPerDay,
    /da 1 a 10 pasti/,
  );
  assert.equal(
    intakeCommand.safeParse({
      answers: { mealsPerDay: "5/6" },
      races: [],
      submit: false,
    }).success,
    false,
  );
});

test("le vecchie risposte libere restano come sono state scritte", () => {
  const stored = {
    status: "submitted",
    answers: { mealsPerDay: "3 pasti + 2 spuntini", best5k: "Circa 26 min" },
    races: [],
    photos: [],
    startedAt: now.toISOString(),
    updatedAt: now.toISOString(),
    submittedAt: now.toISOString(),
  };
  assert.equal(intake.safeParse(stored).success, true);
  assert.equal(
    intakeAnswerText(intakeField("mealsPerDay"), "3 pasti + 2 spuntini"),
    "3 pasti + 2 spuntini",
  );
  assert.equal(intakeAnswerText(intakeField("mealsPerDay"), 5), "5 pasti");
  // A draft asks the old answers again instead of blocking every step.
  assert.deepEqual(
    intakeInputValues({
      mealsPerDay: "3 pasti",
      best5k: "26:30",
      city: "Roma",
    }),
    { best5k: "26:30", city: "Roma" },
  );
  const sent = applyIntake(
    state(),
    "s",
    command({ submit: true, privacy: true }),
    today,
    now,
  );
  sent.students[0].intake = {
    ...sent.students[0].intake,
    answers: {
      ...sent.students[0].intake.answers,
      mealsPerDay: "3 pasti + 2 spuntini",
    },
  };
  const salute = mcpStudentIntake(sent, "s").sezioni.find(
    (s) => s.titolo === "Alimentazione e salute",
  );
  assert.equal(
    salute.risposte["Quanti pasti fai al giorno?"],
    "3 pasti + 2 spuntini",
  );
});
