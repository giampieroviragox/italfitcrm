import assert from "node:assert/strict";
import test from "node:test";
import {
  nextPersonalStart,
  publishPersonalPlan,
} from "../src/modules/crm/personal-plans.ts";
import { cycleEnd } from "../src/modules/crm/plan-cycles.ts";

const plan = (extra = {}) => ({
  id: "p2",
  title: "Piano 2",
  description: "",
  status: "published",
  studentId: "s",
  sessions: [
    {
      id: "a",
      name: "A",
      exercises: [
        {
          id: "e",
          name: "Squat",
          sets: 3,
          reps: "8",
          restSeconds: 90,
          notes: "",
        },
      ],
    },
  ],
  ...extra,
});
const base = () => ({
  version: 1,
  tiers: [],
  properties: [],
  admins: [
    {
      id: "coach",
      name: "Team Italfit Online",
      email: "c@example.com",
      role: "admin",
      status: "active",
    },
  ],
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
      onlineSubscriptions: [
        {
          id: "sub",
          createdAt: "2026-11-01T10:00:00.000Z",
          durationMonths: 3,
          startsOn: "2026-11-16",
          endsOn: "2027-02-07",
          coachId: "coach",
          price: 39000,
        },
      ],
    },
  ],
  assignments: [
    {
      id: "a1",
      studentId: "s",
      planId: "p1",
      month: "2026-11",
      startsOn: "2026-11-16",
      endsOn: cycleEnd("2026-11-16"),
      createdAt: "2026-11-16T10:00:00.000Z",
      snapshot: { title: "Piano 1", description: "", sessions: [] },
    },
  ],
});
const today = "2026-12-07";

test("pubblicare il piano di un cliente lo mette nel suo prossimo ciclo", () => {
  const state = base();
  assert.equal(nextPersonalStart(state, "s", today), "2026-12-14");
  const next = publishPersonalPlan(state, plan(), "2026-12-14", today);
  const added = next.assignments.at(-1);
  assert.equal(added.planId, "p2");
  assert.equal(added.startsOn, "2026-12-14");
  assert.equal(added.endsOn, "2027-01-10");
  assert.equal(added.coachId, "coach");
  assert.equal(added.snapshot.title, "Piano 2");
  // Una data che si sovrappone al ciclo in corso è rifiutata.
  assert.throws(
    () => publishPersonalPlan(state, plan(), "2026-12-01", today),
    /sovrappone/,
  );
  // Le bozze e i piani senza cliente non vengono messi nei cicli.
  assert.equal(
    publishPersonalPlan(state, plan({ status: "draft" }), "2026-12-14", today),
    state,
  );
  assert.equal(
    publishPersonalPlan(
      state,
      plan({ studentId: undefined }),
      "2026-12-14",
      today,
    ),
    state,
  );
});

test("modificare un piano pubblicato aggiorna i cicli non ancora finiti", () => {
  const state = base();
  const published = publishPersonalPlan(state, plan(), "2026-12-14", today);
  const edited = publishPersonalPlan(
    published,
    plan({ title: "Piano 2 corretto" }),
    "2027-01-11",
    today,
  );
  const own = edited.assignments.filter((a) => a.planId === "p2");
  assert.equal(own.length, 1);
  assert.equal(own[0].startsOn, "2026-12-14");
  assert.equal(own[0].snapshot.title, "Piano 2 corretto");
  // Un ciclo già finito conserva la sua copia.
  const later = publishPersonalPlan(
    published,
    plan({ title: "Dopo" }),
    "2027-01-11",
    "2027-02-01",
  );
  assert.equal(
    later.assignments.find((a) => a.planId === "p2").snapshot.title,
    "Piano 2",
  );
});
