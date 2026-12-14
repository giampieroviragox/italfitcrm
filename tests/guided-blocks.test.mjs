import assert from "node:assert/strict";
import test from "node:test";
import {
  annotateLoads,
  levelPrescription,
  liftBasisKg,
  studentSessions,
} from "../src/modules/crm/guided-loads.ts";
import { testMaxes } from "../src/modules/crm/workout-progress.ts";
import { feedbackIsOpen } from "../src/modules/crm/cycle-feedback.ts";
import { applyDraftPlan } from "../src/modules/crm/mcp-plans.ts";
import {
  isFitnessData,
  validateSessions,
} from "../src/modules/crm/fitness-logic.ts";

const squat = {
  id: "sq",
  name: "Back Squat",
  sets: 4,
  reps: "6",
  restSeconds: 180,
  notes: "",
  levels: { base: "4 × 5 @ 65%", advanced: "5x6 @ 75% + 1 AMRAP @ 70%" },
  lift: { name: "Back Squat" },
};
const max = (exercise, reps, kg, date = "2026-11-03") => ({
  id: `${exercise}-${reps}-${date}`,
  exercise,
  reps,
  kg,
  date,
  createdAt: `${date}T10:00:00.000Z`,
});

test("each level has its own text and set count", () => {
  assert.deepEqual(levelPrescription(squat, "base"), {
    text: "4 × 5 @ 65%",
    sets: 4,
  });
  assert.equal(levelPrescription(squat, "advanced").sets, 5);
  assert.equal(levelPrescription(squat, undefined).text, "4 × 5 @ 65%");
  assert.equal(
    levelPrescription(
      { ...squat, levels: { base: 'Max reps in 60"', advanced: "" } },
      "advanced",
    ).sets,
    4,
    "no leading set count: keeps sets; empty advanced falls back to base",
  );
  assert.deepEqual(levelPrescription({ sets: 3, reps: "8–10" }, "base"), {
    text: "3 × 8–10",
    sets: 3,
  });
});

test("percentages become kg from the student's max (3RM × 1.07, derived lifts)", () => {
  const maxes = [max("back squat", 3, 100), max("Back Squat", 5, 90)];
  const basis = liftBasisKg(maxes, squat, { rm: 3, factor: 1.07 });
  assert.equal(basis, 107);
  assert.equal(annotateLoads("4 × 5 @ 65%", basis), "4 × 5 @ 65% (≈ 69,5 kg)");
  assert.equal(
    annotateLoads("6@70% + 4@78%", 100),
    "6@70% (≈ 70 kg) + 4@78% (≈ 78 kg)",
  );
  assert.equal(annotateLoads("4 × 5 @ 65%", undefined), "4 × 5 @ 65%");
  const front = {
    ...squat,
    name: "Front Squat",
    lift: { name: "Back Squat", factor: 0.8 },
  };
  assert.equal(liftBasisKg(maxes, front, { rm: 5, factor: 1 }), 72);
  assert.equal(liftBasisKg([], squat, { rm: 3, factor: 1.07 }), undefined);
  assert.equal(
    liftBasisKg(maxes, { name: "Plank" }, { rm: 3, factor: 1 }),
    undefined,
  );
  const [session] = studentSessions(
    {
      sessions: [{ id: "a", name: "A", exercises: [squat] }],
      loadBasis: { rm: 3, factor: 1.07 },
    },
    "advanced",
    maxes,
  );
  assert.equal(session.exercises[0].sets, 5);
  assert.match(session.exercises[0].shown, /75% \(≈ 80,5 kg\)/);
});

test("a completed test session turns the heaviest valid set into a max", () => {
  const session = {
    id: "t1",
    name: "Test day",
    exercises: [
      { ...squat, id: "test", test: { rm: 3 } },
      { ...squat, id: "plain", lift: undefined },
    ],
  };
  const logs = [
    {
      exerciseId: "test",
      sets: [
        { reps: 3, kg: 90 },
        { reps: 3, kg: 100 },
        { reps: 2, kg: 105 },
      ],
    },
    { exerciseId: "plain", sets: [{ reps: 5, kg: 80 }] },
  ];
  const now = new Date("2026-11-05T09:00:00Z");
  const first = testMaxes([], session, logs, "2026-11-05", now);
  assert.equal(first.length, 1);
  assert.deepEqual(
    [first[0].exercise, first[0].reps, first[0].kg, first[0].date],
    ["Back Squat", 3, 100, "2026-11-05"],
  );
  // Saving the same day again replaces the automatic record.
  const again = testMaxes(
    first,
    session,
    [{ ...logs[0], sets: [{ reps: 3, kg: 102.5 }] }],
    "2026-11-05",
    now,
  );
  assert.deepEqual(
    again.map((m) => m.kg),
    [102.5],
  );
  // A coach record of the same day is kept.
  const coach = { ...first[0], id: "coach", recordedBy: "Giorgio" };
  assert.equal(testMaxes([coach], session, logs, "2026-11-05", now).length, 2);
  assert.equal(testMaxes([], session, [], "2026-11-05", now).length, 0);
});

test("optional sessions are not needed to finish a plan", () => {
  const assignment = {
    id: "a1",
    createdAt: "2026-11-01T00:00:00.000Z",
    month: "2026-11",
    startsOn: "2026-11-02",
    endsOn: "2026-11-29",
    snapshot: {
      title: "Blocco 1",
      description: "",
      sessions: [
        { id: "s1", name: "A", exercises: [] },
        { id: "s2", name: "E", optional: true, exercises: [] },
      ],
    },
  };
  const done = (ids) =>
    ids.map((sessionId) => ({
      assignmentId: "a1",
      assignmentCreatedAt: assignment.createdAt,
      sessionId,
      completed: true,
      notes: "",
      updatedAt: "",
    }));
  assert.equal(feedbackIsOpen(assignment, done(["s1"]), "2026-11-05"), true);
  assert.equal(feedbackIsOpen(assignment, [], "2026-11-05"), false);
});

test("imported blocks keep their number, intro, weeks and load basis; levels are validated", () => {
  const state = {
    version: 1,
    tiers: [],
    properties: [],
    admins: [],
    students: [],
    plans: [],
  };
  const { plan } = applyDraftPlan(
    state,
    {
      destinatario: { programmaGuidato: "hybrid", blocco: 1 },
      title: "Hybrid Performance — Block 1",
      description: "",
      intro: "Legenda",
      weeks: [{ week: 1, title: "Test", guidance: "Stabilisci i valori." }],
      loadBasis: { rm: 3, factor: 1.07 },
      sessions: [
        {
          name: "Sessione A",
          week: 1,
          optional: false,
          exercises: [{ ...squat, id: undefined, test: { rm: 3 } }],
        },
      ],
    },
    () => crypto.randomUUID(),
  );
  assert.deepEqual(
    [plan.guidedCategory, plan.blockNumber, plan.intro, plan.loadBasis.factor],
    ["hybrid", 1, "Legenda", 1.07],
  );
  assert.equal(plan.weeks[0].title, "Test");
  assert.ok(isFitnessData({ plans: [plan] }));
  assert.ok(
    !isFitnessData({ plans: [{ ...plan, loadBasis: { rm: 2, factor: 1 } }] }),
  );
  assert.ok(
    !isFitnessData({
      plans: [{ ...plan, guidedCategory: undefined }],
    }),
    "block number only on guided plans",
  );
  assert.throws(
    () =>
      validateSessions({
        status: "published",
        sessions: [
          {
            id: "s",
            name: "A",
            exercises: [{ ...squat, levels: { base: "4 × 5", advanced: " " } }],
          },
        ],
      }),
    /BASE e AVANZATO/,
  );
  assert.throws(
    () =>
      applyDraftPlan(
        state,
        {
          destinatario: { programmaGuidato: "hybrid", blocco: 0 },
          title: "X",
          description: "",
          sessions: [],
        },
        () => crypto.randomUUID(),
      ),
    /da 1 a 99/,
  );
});

test("personalized plans show kg too, from the exercise's own max or the linked one", () => {
  const maxes = [max("Back Squat", 1, 100), max("Panca piana", 3, 80)];
  const plain = (extra) => ({
    id: "e",
    name: "Back Squat",
    sets: 4,
    reps: "6 @ 70%",
    restSeconds: 120,
    notes: "",
    ...extra,
  });
  const shown = (exercise, loadBasis) =>
    studentSessions(
      { sessions: [{ id: "s", name: "A", exercises: [exercise] }], loadBasis },
      undefined,
      maxes,
    )[0].exercises[0];
  // No load basis: the 1RM of the exercise with the same name.
  assert.equal(shown(plain()).shown, "4 × 6 @ 70% (≈ 70 kg)");
  assert.equal(shown(plain()).sets, 4);
  // Linked lift and a 3RM basis.
  assert.equal(
    shown(plain({ name: "Panca stretta", lift: { name: "panca piana" } }), {
      rm: 3,
      factor: 1,
    }).shown,
    "4 × 6 @ 70% (≈ 56 kg)",
  );
  // No max: the text stays the coach's, with which max to record.
  const none = plain({ name: "Front Squat" });
  assert.equal(shown(none).shown, undefined);
  assert.equal(shown(none).missingMax, "1RM di Front Squat");
  // No percentages: unchanged.
  const reps = plain({ reps: "8-10" });
  assert.equal(shown(reps), reps);
});

test("program texts split into dropdowns at their title lines", async () => {
  const { programSections } =
    await import("../src/modules/crm/program-sections.ts");
  assert.deepEqual(
    programSections(
      "Primo blocco del percorso.\n\nMETODI UTILIZZATI\nRest-pause e drop set.\n\nSPLIT SETTIMANALE\nDistribuzione consigliata:\nLun A · Mer B\nVen C\n\nNOTA CERVICALE:\nSe senti formicolii, fermati.\n\nZONE DI CORSA (dal 2 km TT)\nZ2 conversazionale",
      "Indicazioni del percorso",
    ),
    [
      { title: "Indicazioni del percorso", text: "Primo blocco del percorso." },
      { title: "METODI UTILIZZATI", text: "Rest-pause e drop set." },
      {
        title: "SPLIT SETTIMANALE",
        text: "Distribuzione consigliata:\nLun A · Mer B\nVen C",
      },
      { title: "NOTA CERVICALE", text: "Se senti formicolii, fermati." },
      { title: "ZONE DI CORSA (dal 2 km TT)", text: "Z2 conversazionale" },
    ],
  );
  assert.deepEqual(programSections("Solo testo libero.", "Indicazioni"), [
    { title: "Indicazioni", text: "Solo testo libero." },
  ]);
  assert.deepEqual(programSections("  ", "X"), []);
  // An all-caps line with an empty body is dropped, not shown as an empty menu.
  assert.equal(programSections("REGOLE\n\nTESTO", "X").length, 0);
});

test("le percentuali usano il massimale giusto anche con nomi e scritture diverse", async () => {
  const { annotateLoads, liftBasisKg, liftKey, studentSessions } =
    await import("../src/modules/crm/guided-loads.ts");
  const max = (exercise, reps, kg) => ({
    id: `${exercise}-${reps}`,
    exercise,
    reps,
    kg,
    date: "2026-11-01",
    createdAt: "2026-11-01T10:00:00.000Z",
  });
  const maxes = [max("Front squat", 5, 80), max("Bench press", 1, 100)];
  assert.equal(liftKey("A1. Front squat · back-off"), "front squat");
  // Etichette e varianti non impediscono di trovare il massimale.
  assert.equal(
    liftBasisKg(
      maxes,
      { name: "A1. Front squat · top set" },
      { rm: 5, factor: 1 },
    ),
    80,
  );
  // Sinonimi: Panca piana = Bench press.
  assert.equal(liftBasisKg(maxes, { name: "Panca piana" }, undefined), 100);
  // Massimale mancante: 1RM stimato dal 5RM (Epley: 80 × 7/6).
  assert.equal(
    Math.round(liftBasisKg(maxes, { name: "Front squat" }, undefined)),
    93,
  );
  const basis = (rm) =>
    liftBasisKg(maxes, { name: "Front squat" }, undefined, rm);
  assert.equal(annotateLoads("5 @ 85% FS5", basis), "5 @ 85% (≈ 68 kg) FS5");
  assert.equal(
    annotateLoads("Al 75% del 5RM", basis),
    "Al 75% (≈ 60 kg) del 5RM",
  );
  assert.equal(annotateLoads("5 @ 65–70%", 100), "5 @ 65–70% (≈ 65–70 kg)");
  // Percentuali che non sono di un massimale restano come sono.
  for (const text of [
    "8 @ −10%",
    "+5% rispetto alla settimana 1",
    "al 130% FTP",
    "Pendenza 12%",
    "al 90% del top set",
    "WBr × 80%",
    "+2,5–5% di carico",
  ])
    assert.equal(annotateLoads(text, 100), text, text);
  // Anche le note mostrano i kg.
  const [session] = studentSessions(
    {
      sessions: [
        {
          id: "a",
          name: "A",
          exercises: [
            {
              id: "e",
              name: "Front squat",
              sets: 3,
              reps: "5",
              restSeconds: 120,
              notes: "Al 80% del 5RM",
            },
          ],
        },
      ],
    },
    undefined,
    maxes,
  );
  assert.equal(session.exercises[0].shownNotes, "Al 80% (≈ 64 kg) del 5RM");
});
