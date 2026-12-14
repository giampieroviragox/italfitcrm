import assert from "node:assert/strict";
import test from "node:test";
import { upcomingReminders } from "../src/modules/crm/reminders.ts";

const student = (id, extra = {}) => ({
  id,
  firstName: id.toUpperCase(),
  lastName: "Test",
  email: `${id}@example.com`,
  tierId: "online",
  status: "active",
  joinedAt: "2026-01-01",
  coach: "",
  properties: {},
  ...extra,
});
const state = (students, assignments = []) => ({
  version: 1,
  tiers: [],
  properties: [],
  admins: [],
  students,
  assignments,
});

test("reminders list races, birthdays, plans to prepare and expiring subscriptions in the next days", () => {
  const today = "2026-11-30";
  const s = state([
    student("race", {
      races: [
        { id: "r1", name: "Hyrox Milano", date: "2026-12-05", location: "Rho" },
        { id: "r2", name: "Lontana", date: "2026-12-20" },
        { id: "r3", name: "Passata", date: "2026-11-20" },
      ],
    }),
    // Birthday across the year end, and 29 February on a non-leap year.
    student("bday", { properties: { "data-di-nascita": "1990-12-03" } }),
    student("leap", { properties: { "data-di-nascita": "2000-02-29" } }),
    student("online", {
      onlineSubscriptions: [
        {
          id: "sub",
          startsOn: "2026-09-07",
          endsOn: "2026-12-06",
          durationMonths: 3,
          price: 30000,
          coachId: "",
          createdAt: "2026-09-01T00:00:00Z",
          payments: [],
        },
      ],
    }),
    student("gone", {
      archived: true,
      races: [{ id: "x", name: "No", date: "2026-12-01" }],
    }),
  ]);
  const list = upcomingReminders(s, today);
  assert.deepEqual(
    list.map((r) => [r.kind, r.student.id, r.date]),
    [
      ["plan", "online", "2026-11-30"],
      ["birthday", "bday", "2026-12-03"],
      ["race", "race", "2026-12-05"],
      ["subscription", "online", "2026-12-06"],
    ],
  );
  assert.equal(list[1].detail, "Compie 36 anni");
  assert.equal(list[2].detail, "Hyrox Milano · Rho");
  assert.equal(list[0].href, "/admin/coaching-online/online");
  // Without the permissions, plans and subscriptions are left out.
  assert.deepEqual(
    upcomingReminders(s, today, { plans: false, coaching: false }).map(
      (r) => r.kind,
    ),
    ["birthday", "race"],
  );
  // 29 February is remembered on 28 February in 2027.
  assert.equal(
    upcomingReminders(s, "2027-02-25").find((r) => r.kind === "birthday")?.date,
    "2027-02-28",
  );
});

test("i programmi guidati ricordano il blocco da pubblicare o da assegnare", () => {
  const today = "2026-12-14";
  const enrolled = (id) =>
    student(id, {
      guidedPrograms: [{ category: "hyrox", startsOn: "2026-12-18" }],
    });
  const waiting = upcomingReminders(state([enrolled("g")]), today).filter(
    (r) => r.kind === "guided",
  );
  assert.deepEqual(
    waiting.map((r) => [r.title, r.date, r.href]),
    [
      [
        "Blocco 1 da pubblicare",
        "2026-12-18",
        "/admin/programmi-guidati/hyrox",
      ],
    ],
  );
  const ready = {
    ...state([enrolled("g")]),
    plans: [
      {
        id: "b1",
        title: "Blocco 1",
        status: "published",
        guidedCategory: "hyrox",
        blockNumber: 1,
        publishedAt: "2026-12-01T00:00:00Z",
        sessions: [],
      },
    ],
  };
  assert.equal(
    upcomingReminders(ready, today).find((r) => r.kind === "guided").title,
    "Assegna il Blocco 1",
  );
  // Without the plans permission nothing about programs shows.
  assert.equal(
    upcomingReminders(ready, today, { plans: false }).some(
      (r) => r.kind === "guided",
    ),
    false,
  );
});
