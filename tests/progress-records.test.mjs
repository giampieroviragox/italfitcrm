import assert from "node:assert/strict";
import test from "node:test";
import {
  applyProgressCommand,
  estimatedPaces,
  formatDuration,
  measurementSeries,
  parseDuration,
  progressCommand,
  testHistory,
} from "../src/modules/crm/progress-records.ts";

const state = () => ({
  version: 1,
  tiers: [],
  properties: [],
  admins: [],
  students: [
    {
      id: "s",
      firstName: "Anna",
      lastName: "Test",
      email: "anna@example.com",
      tierId: "online",
      status: "active",
      joinedAt: "2026-01-01",
      coach: "",
      properties: {},
      intake: {
        status: "submitted",
        answers: { weightKg: 70, waistCm: 80 },
        races: [],
        photos: [],
        startedAt: "2026-09-01T10:00:00.000Z",
        updatedAt: "2026-09-01T10:00:00.000Z",
        submittedAt: "2026-09-01T10:00:00.000Z",
      },
    },
  ],
});
const today = "2026-12-14";
const now = new Date("2026-12-14T09:00:00Z");
const add = (s, command, staff) =>
  applyProgressCommand(
    s,
    "s",
    progressCommand.parse(command),
    today,
    now,
    staff,
  );

test("le misure partono dal questionario e si aggiungono nel tempo", () => {
  let s = add(state(), {
    action: "addMeasurement",
    record: { date: "2026-10-01", weightKg: 68.5 },
  });
  s = add(s, {
    action: "addMeasurement",
    record: { date: "2026-11-01", weightKg: 67, waistCm: 77 },
  });
  const student = s.students[0];
  assert.deepEqual(
    measurementSeries(student, "weightKg").map((p) => [p.date, p.value]),
    [
      ["2026-09-01", 70],
      ["2026-10-01", 68.5],
      ["2026-11-01", 67],
    ],
  );
  assert.deepEqual(
    measurementSeries(student, "waistCm").map((p) => p.value),
    [80, 77],
  );
  assert.throws(() =>
    progressCommand.parse({
      action: "addMeasurement",
      record: { date: "2026-11-02" },
    }),
  );
  assert.throws(
    () =>
      add(s, {
        action: "addMeasurement",
        record: { date: "2026-12-31", weightKg: 66 },
      }),
    /futuro/,
  );
});

test("lo studente non elimina ciò che ha inserito il coach", () => {
  const s = add(
    state(),
    {
      action: "addTest",
      record: { test: "run-5k", date: "2026-12-01", value: 1500 },
    },
    "Giorgio Galbiati",
  );
  const result = s.students[0].testResults[0];
  assert.equal(result.recordedBy, "Giorgio Galbiati");
  assert.throws(() => add(s, { action: "removeTest", id: result.id }), /coach/);
  assert.equal(
    add(s, { action: "removeTest", id: result.id }, "Giorgio Galbiati")
      .students[0].testResults.length,
    0,
  );
});

test("i tempi si scrivono come minuti:secondi", () => {
  assert.equal(parseDuration("12:45"), 765);
  assert.equal(parseDuration("1:02:10"), 3730);
  assert.equal(parseDuration("45"), 45);
  assert.equal(parseDuration("12:75"), undefined);
  assert.equal(parseDuration("abc"), undefined);
  assert.equal(formatDuration(3730), "1:02:10");
  assert.equal(formatDuration(765), "12:45");
});

test("i ritmi vengono dall'ultimo test di corsa", () => {
  // 5 km in 25:00 → 5:00/km.
  const results = [
    {
      id: "a",
      test: "run-5k",
      date: "2026-11-01",
      value: 1500,
      createdAt: "2026-11-01T10:00:00.000Z",
    },
    {
      id: "b",
      test: "squat-4min",
      date: "2026-12-01",
      value: 120,
      createdAt: "2026-12-01T10:00:00.000Z",
    },
  ];
  const paces = estimatedPaces(results);
  assert.equal(paces.source.result, "25:00");
  assert.equal(paces.predictions[0].pace, "5:00/km");
  assert.match(paces.predictions[1].time, /^52:/);
  assert.ok(paces.zones.find((z) => z.name.startsWith("Facile")));
  // Cooper: 2800 m in 12 minuti → VO2max ≈ 51.3.
  const cooper = estimatedPaces([
    {
      id: "c",
      test: "cooper",
      date: "2026-12-05",
      value: 2800,
      createdAt: "2026-12-05T10:00:00.000Z",
    },
  ]);
  assert.equal(cooper.vo2max, 51.3);
  assert.equal(estimatedPaces([results[1]]), null);
});

test("lo storico dei test indica ultimo e migliore nel verso giusto", () => {
  const h = testHistory([
    {
      id: "1",
      test: "row-2k",
      date: "2026-10-01",
      value: 480,
      createdAt: "2026-10-01T10:00:00.000Z",
    },
    {
      id: "2",
      test: "row-2k",
      date: "2026-11-01",
      value: 470,
      createdAt: "2026-11-01T10:00:00.000Z",
    },
    {
      id: "3",
      test: "row-2k",
      date: "2026-12-01",
      value: 475,
      createdAt: "2026-12-01T10:00:00.000Z",
    },
  ]);
  assert.equal(h[0].latest.value, 475);
  assert.equal(h[0].best.value, 470);
});

test("le zone «P3K + N″» diventano il ritmo dello studente", async () => {
  const { relativePace, threeKmPace } =
    await import("../src/modules/crm/progress-records.ts");
  const direct = threeKmPace([
    {
      id: "a",
      test: "run-3k",
      date: "2026-12-01",
      value: 840,
      createdAt: "2026-12-01T10:00:00.000Z",
    },
  ]);
  assert.equal(direct, 280);
  assert.equal(relativePace("P3K + 60″/km", direct), "5:40/km");
  assert.equal(relativePace("P3K + 40–45″/km", direct), "5:20–5:25/km");
  assert.equal(relativePace("P3K − 5″/km", direct), "4:35/km");
  assert.equal(relativePace("5:15–5:35/km", direct), undefined);
  assert.equal(relativePace("P3K + 60″/km", undefined), undefined);
});

test("il questionario dà i primi risultati dei test e quindi i ritmi", async () => {
  const { estimatedPaces, isQuestionnaireResult, studentTestResults } =
    await import("../src/modules/crm/progress-records.ts");
  const student = {
    intake: {
      status: "submitted",
      answers: { best5k: "25:00", best10k: "52′30″", pullUps: 6, pushUps: 0 },
      races: [],
      photos: [],
      startedAt: "2026-09-01T10:00:00.000Z",
      updatedAt: "2026-09-01T10:00:00.000Z",
      submittedAt: "2026-09-01T10:00:00.000Z",
    },
    testResults: [],
  };
  const results = studentTestResults(student);
  assert.deepEqual(
    results.map((r) => [r.test, r.value, r.date]),
    [
      ["run-5k", 1500, "2026-09-01"],
      ["run-10k", 3150, "2026-09-01"],
      ["pull-up-max", 6, "2026-09-01"],
    ],
  );
  assert.ok(results.every(isQuestionnaireResult));
  assert.equal(estimatedPaces(results).source.test, "5 km al massimo");
  assert.deepEqual(studentTestResults({ testResults: [] }), []);
});
