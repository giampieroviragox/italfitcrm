import assert from "node:assert/strict";
import test from "node:test";
import {
  assignGuidedBlocks,
  blockSlots,
  guidedMissingBlocks,
  guidedReady,
  guidedRow,
  guidedRows,
  isAssignable,
  programBlocks,
  setGuidedEnrollment,
} from "../src/modules/crm/guided-todo.ts";
import { cycleEnd, shiftDay } from "../src/modules/crm/plan-cycles.ts";
import { assertFitnessTransition } from "../src/modules/crm/fitness-logic.ts";

const today = "2026-12-19";
const sessions = [
  {
    id: "s1",
    name: "Forza",
    exercises: [
      {
        id: "e1",
        name: "Squat",
        sets: 3,
        reps: "8",
        restSeconds: 90,
        notes: "",
      },
    ],
  },
];
const block = (guidedCategory, blockNumber, status = "published") => ({
  id: `${guidedCategory}-${blockNumber}`,
  title: `${guidedCategory} ${blockNumber}`,
  description: "",
  status,
  sessions,
  guidedCategory,
  blockNumber,
});
const given = (studentId, blockNumber, startsOn, extra = {}) => ({
  id: `${studentId}-${blockNumber}`,
  studentId,
  planId: `hyrox-${blockNumber}`,
  month: startsOn.slice(0, 7),
  startsOn,
  endsOn: cycleEnd(startsOn),
  guidedCategory: "hyrox",
  blockNumber,
  level: "base",
  createdAt: `${startsOn}T10:00:00.000Z`,
  snapshot: { title: `hyrox ${blockNumber}`, description: "", sessions },
  ...extra,
});
const person = (id, startsOn, extra = {}) => ({
  id,
  firstName: id,
  lastName: "Test",
  email: `${id}@example.com`,
  status: "active",
  tierId: "guided",
  joinedAt: "2026-10-01",
  coach: "",
  tags: [],
  properties: {},
  ...(startsOn ? { guidedPrograms: [{ category: "hyrox", startsOn }] } : {}),
  ...extra,
});
const state = (students, assignments = [], plans) => ({
  version: 1,
  tiers: [
    {
      id: "guided",
      name: "Programma guidato",
      description: "",
      archived: false,
      entitlements: { guided: true, plans: false, lessons: false },
    },
    {
      id: "studio",
      name: "Sede",
      description: "",
      archived: false,
      entitlements: { plans: false, lessons: true },
    },
  ],
  properties: [],
  admins: [],
  students,
  plans: plans ?? [block("hyrox", 1), block("hyrox", 2, "draft")],
  assignments,
});
const rowOf = (s, id) =>
  guidedRow(
    s,
    s.students.find((x) => x.id === id),
    "hyrox",
    today,
  );

test("ogni iscritto ha uno stato: da assegnare, in attesa, in corso, da iniziare, non più iscritto", () => {
  const ending = shiftDay(today, -25);
  const s = state(
    [
      person("nuovo", today),
      person("finito", ending),
      person("meta", "2026-12-10"),
      person("futuro", "2027-01-15"),
      person("uscito"),
      person("mai"),
      person("archiviato", today, { archived: true }),
    ],
    [
      given("finito", 1, ending),
      given("meta", 1, "2026-12-10"),
      given("uscito", 1, "2026-10-01"),
    ],
  );
  const rows = guidedRows(s, today);
  assert.deepEqual(
    Object.fromEntries(rows.map((r) => [r.student.id, r.status])),
    {
      nuovo: "ready",
      finito: "waiting",
      meta: "running",
      futuro: "upcoming",
      uscito: "left",
    },
  );
  assert.equal(rows.at(-1).student.id, "uscito");
  assert.deepEqual(
    guidedReady(rows).map((r) => r.student.id),
    ["nuovo"],
  );
  const missing = guidedMissingBlocks(s, rows);
  assert.equal(missing.length, 1);
  assert.equal(missing[0].blockNumber, 2);
  assert.equal(missing[0].draft.id, "hyrox-2");
  assert.equal(missing[0].dueOn, shiftDay(ending, 28));
});

test("il blocco si assegna per quattro settimane, con il livello dell’iscritto", () => {
  const s = setGuidedEnrollment(state([person("a")]), "a", "hyrox", {
    startsOn: today,
    level: "advanced",
  });
  const row = rowOf(s, "a");
  assert.ok(isAssignable(row));
  const next = assignGuidedBlocks(s, [row]);
  const [a] = next.assignments;
  assert.deepEqual(
    [a.blockNumber, a.level, a.startsOn, a.endsOn],
    [1, "advanced", today, cycleEnd(today)],
  );
  assertFitnessTransition(s, next);
  assert.equal(rowOf(next, "a").status, "running");
  // Se nel frattempo il blocco torna in bozza non si assegna.
  assert.throws(
    () =>
      assignGuidedBlocks(
        { ...s, plans: s.plans.map((p) => ({ ...p, status: "draft" })) },
        [row],
      ),
    /cambiato/,
  );
});

test("senza tier dei programmi guidati il blocco non si assegna", () => {
  const s = state([person("a", today, { tierId: "studio" })]);
  const row = rowOf(s, "a");
  assert.equal(row.enabled, false);
  assert.equal(isAssignable(row), false);
});

test("chi si reiscrive riparte dal blocco successivo, dal nuovo giorno", () => {
  const before = state(
    [person("a")],
    [given("a", 1, "2026-09-01")],
    [block("hyrox", 1), block("hyrox", 2)],
  );
  assert.equal(rowOf(before, "a").status, "left");
  const s = setGuidedEnrollment(before, "a", "hyrox", {
    startsOn: "2026-12-18",
    level: "base",
  });
  const row = rowOf(s, "a");
  assert.equal(row.state.blockNumber, 2);
  assert.equal(row.state.dueOn, "2026-12-18");
  // Chi non ha mai smesso mantiene il suo ritmo.
  const kept = state(
    [person("b", "2026-11-20")],
    [given("b", 1, "2026-11-20")],
  );
  assert.equal(rowOf(kept, "b").state.dueOn, "2026-12-18");
});

test("i blocchi di uno studente: ricevuti, pronti e da creare", () => {
  const s = state([person("a", today)], [given("a", 1, "2026-11-21")]);
  const slots = blockSlots(s.plans, rowOf(s, "a"));
  assert.deepEqual(
    slots.map((x) => [x.number, x.assignment?.id, x.plan?.status]),
    [
      [1, "a-1", "published"],
      [2, undefined, "draft"],
    ],
  );
  const { blocks, archived, nextNumber } = programBlocks(
    [block("hyrox", 1), block("hyrox", 3, "archived"), block("hybrid", 5)],
    "hyrox",
  );
  assert.deepEqual([blocks.length, archived.length, nextNumber], [1, 1, 4]);
});
