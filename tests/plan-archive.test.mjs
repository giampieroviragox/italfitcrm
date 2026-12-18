import test from "node:test";
import assert from "node:assert/strict";
import { prepareWorkoutEntry } from "../src/modules/crm/workout-progress.ts";
import { studentProjection } from "../src/modules/crm/student-portal-model.ts";
import { prepareTransition } from "../src/modules/crm/transition.ts";
import { validateStaffUpdate } from "../src/modules/crm/server/validation.ts";
import {
  archiveAssignment,
  nextPersonalStart,
  publishPersonalPlan,
} from "../src/modules/crm/personal-plans.ts";
import { planRows } from "../src/modules/crm/accounting.ts";
import { assignmentsInPeriod } from "../src/modules/crm/online-coaching.ts";
import { currentAssignment, trackDue } from "../src/modules/crm/plan-cycles.ts";
const ex = {
  id: "exercise",
  name: "Corsa",
  sets: 1,
  reps: "30 min · 6:00/km",
  restSeconds: 0,
  notes: "",
};
const session = {
  id: "session",
  name: "Facile",
  week: 1,
  day: "Martedì",
  kind: "run",
  preparation: "Riscaldamento",
  cooldown: "Defaticamento",
  guidance: "Piano",
  exercises: [ex],
};
const plan = {
  id: "plan",
  title: "Blocco",
  description: "",
  status: "published",
  program: {
    goal: "Base",
    startsOn: "2026-08-31",
    endsOn: "2026-09-28",
    guidance: "",
    paceZones: [{ name: "Z2", pace: "6:00/km" }],
  },
  sessions: Array.from({ length: 16 }, (_, i) => ({
    ...session,
    id: "session" + i,
    week: Math.floor(i / 4) + 1,
  })),
};
const assignment = {
  id: "a",
  studentId: "s",
  planId: "plan",
  month: "2026-11",
  createdAt: "2026-11-01T00:00:00.000Z",
  snapshot: {
    title: plan.title,
    description: "",
    program: plan.program,
    sessions: plan.sessions,
  },
};
const student = (id) => ({
  id,
  firstName: "Test",
  lastName: id,
  email: id + "@example.com",
  tierId: "online",
  status: "active",
  joinedAt: "2026-11-01",
  coach: "",
  properties: {},
  revision: 0,
  notes: [],
  history: [],
});
const state = () => ({
  version: 1,
  students: [student("s"), student("other")],
  admins: [
    {
      id: "owner",
      name: "Owner",
      email: "owner@example.com",
      role: "owner",
      status: "active",
    },
  ],
  properties: [],
  tiers: [
    {
      id: "online",
      name: "Online",
      description: "",
      archived: false,
      entitlements: { plans: true, lessons: false, monthlyBookingLimit: null },
    },
  ],
  plans: [structuredClone(plan)],
  assignments: [structuredClone(assignment)],
});
const access = {
  user_id: "owner",
  role: "owner",
  record_id: "owner",
  active: true,
  accepted_at: "2026-11-01T00:00:00.000Z",
};
const withLog = () =>
  prepareWorkoutEntry(state(), "s", {
    assignmentId: "a",
    assignmentCreatedAt: assignment.createdAt,
    sessionId: "session0",
    completed: true,
    notes: "fatto",
  });

/** A staff save: server validation, then the history of the student. */
const save = (current, next) =>
  prepareTransition(current, validateStaffUpdate(current, next, access), {
    id: "owner",
    name: "Owner",
  });

test("archiviare un piano lo toglie allo studente senza perdere niente", () => {
  const current = withLog();
  const next = save(current, archiveAssignment(current, "a", true));
  assert.equal(next.assignments.length, 1);
  assert.ok(next.assignments[0].archivedAt);
  const s = next.students.find((x) => x.id === "s");
  assert.equal(s.workoutEntries.length, 1, "allenamenti e note restano");
  assert.equal(s.workoutEntries[0].notes, "fatto");
  assert.ok(s.history.some((h) => h.text === "Piano archiviato"));
  // Lo studente non vede né il piano né i suoi allenamenti.
  const seen = studentProjection(next, "s");
  assert.deepEqual(seen.assignments, []);
  assert.deepEqual(seen.workoutEntries, []);
  assert.throws(
    () =>
      prepareWorkoutEntry(next, "s", {
        assignmentId: "a",
        assignmentCreatedAt: assignment.createdAt,
        sessionId: "session1",
        completed: true,
        notes: "",
      }),
    /cambiato/,
  );
  // Non conta nel pacchetto, nei cicli e in contabilità.
  assert.equal(planRows(current, "2026-11").length, 1);
  assert.deepEqual(planRows(next, "2026-11"), []);
  assert.deepEqual(
    assignmentsInPeriod(next.assignments, "s", {
      startsOn: "2026-11-01",
      endsOn: "2027-01-31",
    }),
    [],
  );
  assert.equal(currentAssignment(next.assignments, "2026-11-10"), undefined);
  assert.equal(trackDue(next.assignments, "2026-11-10").state, "due");

  // Ripristinato, torna tutto com'era.
  const back = save(next, archiveAssignment(next, "a", false));
  assert.deepEqual(back.assignments, current.assignments);
  const again = studentProjection(back, "s");
  assert.equal(again.assignments.length, 1);
  assert.equal(again.workoutEntries.length, 1);
  assert.equal(
    back.students.find((x) => x.id === "s").history.at(-1).text,
    "Piano ripristinato",
  );
});

test("al posto di un piano archiviato se ne può dare un altro; per ripristinarlo si libera il ciclo", () => {
  const current = withLog();
  Object.assign(current.assignments[0], {
    startsOn: "2026-11-02",
    endsOn: "2026-11-29",
  });
  const archived = archiveAssignment(current, "a", true);
  const today = "2026-11-10";
  assert.equal(nextPersonalStart(archived, "s", today), today);
  const other = { ...plan, id: "nuovo", title: "Nuovo", studentId: "s" };
  const withOther = { ...archived, plans: [...archived.plans, other] };
  const given = publishPersonalPlan(withOther, other, "2026-11-09", today);
  assert.equal(given.assignments.length, 2);
  save(withOther, given);
  assert.throws(
    () => archiveAssignment(given, "a", false),
    /c’è già «Nuovo»: archivialo prima/,
  );
  const fresh = given.assignments.find((a) => a.planId === "nuovo").id;
  const swapped = archiveAssignment(
    archiveAssignment(given, fresh, true),
    "a",
    false,
  );
  assert.equal(swapped.assignments.filter((a) => a.archivedAt).length, 1);
  // Modificare un piano archiviato non lo ridà al cliente.
  const edited = publishPersonalPlan(
    swapped,
    { ...other, title: "Nuovo bis" },
    "2026-12-07",
    today,
  );
  assert.equal(edited.assignments.length, 2);
  assert.ok(edited.assignments.find((a) => a.id === fresh).archivedAt);
});

test("i piani non si cancellano più: il server rifiuta chi li toglie", () => {
  const current = withLog();
  for (const key of ["assignments", "plans"])
    assert.throws(
      () => validateStaffUpdate(current, { ...current, [key]: [] }, access),
      /Archivia/,
    );
});
