import assert from "node:assert/strict";
import test from "node:test";
import { onlineMonth } from "../src/modules/crm/accounting.ts";
import {
  closedAssignments,
  guidedOpen,
  liveSubscription,
  renewalShift,
  romeDay,
  studentSubscriptionView,
  syncGuidedSubscription,
} from "../src/modules/crm/guided-subscriptions.ts";
import { guidedRow, isAssignable } from "../src/modules/crm/guided-todo.ts";
import { projectState, staffScope } from "../src/modules/crm/permissions.ts";
import { upcomingReminders } from "../src/modules/crm/reminders.ts";
import { isCrmState } from "../src/modules/crm/schema.ts";
import { studentProjection } from "../src/modules/crm/student-portal-model.ts";
import { prepareTransition } from "../src/modules/crm/transition.ts";
import { prepareWorkoutEntry } from "../src/modules/crm/workout-progress.ts";
import { validateStaffUpdate } from "../src/modules/crm/server/validation.ts";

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
const block = (blockNumber, extra = {}) => ({
  id: `hyrox-${blockNumber}`,
  title: `Hyrox ${blockNumber}`,
  description: "",
  status: "published",
  publishedAt: "2026-12-01T10:00:00.000Z",
  sessions,
  guidedCategory: "hyrox",
  blockNumber,
  ...extra,
});
const base = (plans = [block(1), block(2)], students = []) => ({
  version: 1,
  students,
  tiers: [
    {
      id: "guided",
      name: "Programma guidato",
      description: "",
      archived: false,
      entitlements: {
        guided: true,
        plans: false,
        lessons: false,
        monthlyBookingLimit: null,
      },
    },
  ],
  properties: [],
  admins: [
    {
      id: "owner",
      name: "Owner",
      email: "owner@example.com",
      role: "owner",
      status: "active",
    },
  ],
  plans,
  assignments: [],
});
const first = {
  id: "in_1",
  amount: 4700,
  date: "2027-01-04T09:00:00.000Z",
};
const second = {
  id: "in_2",
  amount: 4700,
  date: "2027-02-01T10:00:00.000Z",
};
const data = (extra = {}) => ({
  id: "sub_1",
  customerId: "cus_1",
  category: "hyrox",
  status: "active",
  startedAt: "2027-01-04T09:00:00.000Z",
  periodEnd: "2027-02-01T09:00:00.000Z",
  price: 4700,
  payments: [first],
  buyer: {
    email: "Anna@Example.com",
    firstName: "Anna",
    lastName: "Prova",
    phone: "+39333",
  },
  ...extra,
});
const at = (iso) => new Date(iso);
const sync = (state, d, now = "2027-01-04T09:01:00.000Z") => {
  const result = syncGuidedSubscription(state, d, {
    coachName: "Giorgio Galbiati",
    now: at(now),
  });
  // Every result must pass the same checks as a real write.
  const saved = prepareTransition(state, result.state, {
    id: "owner",
    name: "Stripe",
  });
  assert.ok(isCrmState(saved));
  return { ...result, state: saved };
};
const only = (state) => state.students[0];
const open = (state, now) =>
  guidedOpen(only(state), state.assignments, "hyrox", at(now));

test("the first payment creates the client, enrolled with block 1", () => {
  const { state, created, newPayments } = sync(base(), data());
  const s = only(state);
  assert.equal(created, true);
  assert.equal(newPayments, 1);
  assert.equal(s.email, "anna@example.com");
  assert.deepEqual(s.tierIds, ["guided"]);
  assert.deepEqual(s.guidedPrograms, [
    { category: "hyrox", startsOn: "2027-01-04", level: "base" },
  ]);
  const [a] = state.assignments;
  assert.equal(a.blockNumber, 1);
  assert.equal(a.startsOn, "2027-01-04");
  assert.equal(a.endsOn, "2027-01-31");
  assert.equal(s.guidedSubscriptions[0].payments[0].assignmentId, a.id);
});

test("nothing enters the CRM before a payment, and repeating changes nothing", () => {
  const empty = base();
  assert.equal(sync(empty, data({ payments: [] })).studentId, undefined);
  const one = sync(empty, data()).state;
  const again = sync(one, data());
  assert.equal(again.newPayments, 0);
  assert.deepEqual(again.state, one);
});

test("a renewal opens the next block right after the first", () => {
  const one = sync(base(), data()).state;
  const two = sync(
    one,
    data({
      payments: [first, second],
      periodEnd: "2027-03-01T09:00:00.000Z",
    }),
    second.date,
  ).state;
  assert.deepEqual(
    two.assignments.map((a) => [a.blockNumber, a.startsOn]),
    [
      [1, "2027-01-04"],
      [2, "2027-02-01"],
    ],
  );
  assert.equal(
    renewalShift(
      two,
      only(two).id,
      only(two).guidedSubscriptions[0],
      at(second.date),
    ),
    undefined,
  );
});

test("a failed renewal hides the program; paying later gives four whole weeks", () => {
  const one = sync(base(), data()).state;
  const periodEnd = "2027-03-01T09:00:00.000Z";
  const failed = sync(
    one,
    data({ status: "past_due", periodEnd }),
    "2027-02-01T10:05:00.000Z",
  ).state;
  assert.equal(open(failed, "2027-02-01T10:06:00.000Z"), false);
  assert.equal(
    closedAssignments(
      only(failed),
      failed.assignments,
      at("2027-02-01T10:06:00.000Z"),
    ).size,
    1,
  );
  const row = guidedRow(failed, only(failed), "hyrox", "2027-02-01");
  assert.equal(row.status, "unpaid");
  assert.equal(isAssignable(row), false);
  assert.ok(
    upcomingReminders(failed, "2027-02-01").some(
      (r) => r.title === "Rinnovo non pagato",
    ),
  );
  const late = { ...second, date: "2027-02-06T10:00:00.000Z" };
  const paid = sync(
    failed,
    data({ payments: [first, late], periodEnd }),
    late.date,
  ).state;
  assert.equal(open(paid, "2027-02-06T10:01:00.000Z"), true);
  assert.equal(paid.assignments[1].startsOn, "2027-02-06");
  assert.deepEqual(
    renewalShift(
      paid,
      only(paid).id,
      only(paid).guidedSubscriptions[0],
      at(late.date),
    ),
    { to: "2027-03-06T09:00:00.000Z", reason: "full-weeks" },
  );
});

test("a cancelled subscription stays open until the paid weeks end", () => {
  const one = sync(base(), data()).state;
  const endsAt = "2027-02-01T09:00:00.000Z";
  const leaving = sync(one, data({ endsAt }), "2027-01-10T09:00:00.000Z").state;
  assert.equal(open(leaving, "2027-01-30T09:00:00.000Z"), true);
  assert.equal(
    studentSubscriptionView(
      only(leaving),
      leaving.assignments,
      at("2027-01-10T09:00:00.000Z"),
    ).phase,
    "ending",
  );
  assert.equal(
    renewalShift(
      base([block(1)]),
      only(leaving).id,
      only(leaving).guidedSubscriptions[0],
      at("2027-01-31T09:00:00.000Z"),
    ),
    undefined,
  );
  const ended = sync(
    leaving,
    data({ status: "ended", endedAt: endsAt }),
    "2027-02-01T09:00:10.000Z",
  ).state;
  assert.equal(open(ended, "2027-02-01T09:01:00.000Z"), false);
  assert.deepEqual(only(ended).guidedPrograms, []);
  assert.equal(liveSubscription(only(ended)), undefined);
  // Coming back: from the block after the last one received.
  const back = sync(
    ended,
    data({
      id: "sub_2",
      startedAt: "2027-04-05T09:00:00.000Z",
      periodEnd: "2027-05-03T09:00:00.000Z",
      payments: [{ ...first, id: "in_9", date: "2027-04-05T09:00:00.000Z" }],
    }),
    "2027-04-05T09:00:00.000Z",
  ).state;
  assert.equal(back.students.length, 1);
  assert.equal(back.assignments[1].blockNumber, 2);
  assert.equal(back.assignments[1].startsOn, "2027-04-05");
  assert.equal(open(back, "2027-04-05T10:00:00.000Z"), true);
});

test("ending at once keeps the paid weeks open, unless they are refunded", () => {
  const one = sync(base(), data()).state;
  const now = "2027-01-10T09:00:00.000Z";
  const ended = data({ status: "ended", endedAt: now });
  assert.equal(open(sync(one, ended, now).state, now), true);
  const refund = [{ id: "re_1", amount: 4700, date: now }];
  const refunded = sync(
    one,
    { ...ended, payments: [{ ...first, refunds: refund }] },
    now,
  ).state;
  assert.equal(open(refunded, now), false);
  const month = onlineMonth(refunded, "2027-01");
  assert.deepEqual(month.guided.map((p) => p.amount).toSorted(), [-4700, 4700]);
  assert.equal(month.collected, 0);
});

test("nobody is charged for a block that is not published", () => {
  const one = sync(base([block(1)]), data()).state;
  const s = only(one);
  const sub = s.guidedSubscriptions[0];
  assert.equal(
    renewalShift(one, s.id, sub, at("2027-01-25T04:00:00.000Z")),
    undefined,
  );
  assert.deepEqual(
    renewalShift(one, s.id, sub, at("2027-01-31T04:00:00.000Z")),
    { to: "2027-02-02T09:00:00.000Z", reason: "block-missing" },
  );
  assert.equal(
    guidedRow(one, s, "hyrox", "2027-01-30").status,
    "waiting",
    "the team sees the block to publish",
  );
  const ready = { ...one, plans: [block(1), block(2)] };
  assert.equal(
    renewalShift(ready, s.id, sub, at("2027-01-31T04:00:00.000Z")),
    undefined,
  );
  const row = guidedRow(ready, s, "hyrox", "2027-01-30");
  assert.equal(row.status, "running");
  assert.equal(isAssignable(row), false, "the renewal will open it");
});

test("a payment without its block gets it when published, for four weeks", () => {
  const one = sync(base([]), data()).state;
  assert.equal(one.assignments.length, 0);
  const published = {
    ...one,
    plans: [block(1, { publishedAt: "2027-01-07T10:00:00.000Z" })],
  };
  const two = sync(published, data(), "2027-01-07T10:01:00.000Z").state;
  assert.equal(two.assignments[0].startsOn, "2027-01-07");
  assert.equal(
    renewalShift(
      two,
      only(two).id,
      only(two).guidedSubscriptions[0],
      at("2027-01-07T10:01:00.000Z"),
    ).to,
    "2027-02-04T09:00:00.000Z",
  );
});

test("an existing client keeps name, tiers and access; a second subscription is flagged", () => {
  const one = sync(base(), data()).state;
  const result = sync(
    one,
    data({
      id: "sub_2",
      category: "hyrox",
      payments: [{ ...first, id: "in_5" }],
      buyer: { email: "anna@example.com", firstName: "Altro", lastName: "X" },
    }),
  );
  assert.equal(result.duplicate, true);
  assert.equal(result.state.students.length, 1);
  assert.equal(only(result.state).firstName, "Anna");
});

test("the student area hides unpaid blocks and refuses workouts on them", () => {
  const one = sync(base(), data()).state;
  const id = only(one).id;
  const past = {
    ...one,
    students: [
      {
        ...only(one),
        guidedSubscriptions: [
          {
            ...only(one).guidedSubscriptions[0],
            status: "past_due",
            payments: [
              {
                ...first,
                assignmentId: one.assignments[0].id,
                refunds: [{ id: "re", amount: 4700, date: first.date }],
              },
            ],
          },
        ],
      },
    ],
  };
  const view = studentProjection(past, id);
  assert.equal(view.assignments.length, 0);
  assert.equal(view.guidedSubscription.phase, "past_due");
  assert.equal(view.guidedSubscription.open, false);
  assert.throws(
    () =>
      prepareWorkoutEntry(past, id, {
        assignmentId: one.assignments[0].id,
        assignmentCreatedAt: one.assignments[0].createdAt,
        sessionId: "s1",
        notes: "",
        completed: true,
      }),
    /chiuso/,
  );
  // Blocks given by the team, without a subscription, are never closed.
  const free = {
    ...one,
    students: [{ ...only(one), guidedSubscriptions: undefined }],
  };
  assert.equal(studentProjection(free, id).assignments.length, 1);
});

test("the team cannot edit payments, unenroll or archive who is still charged", () => {
  const one = sync(base(), data()).state;
  const owner = {
    role: "owner",
    user_id: "owner",
    record_id: "owner",
    active: true,
    accepted_at: null,
  };
  const edit = (change) => ({
    ...one,
    students: [{ ...only(one), ...change }],
  });
  assert.throws(
    () => validateStaffUpdate(one, edit({ guidedPrograms: [] }), owner),
    /Stripe/,
  );
  assert.throws(
    () => validateStaffUpdate(one, edit({ archived: true }), owner),
    /Stripe/,
  );
  assert.deepEqual(
    only(validateStaffUpdate(one, edit({ guidedSubscriptions: [] }), owner))
      .guidedSubscriptions,
    only(one).guidedSubscriptions,
  );
});

test("amounts are hidden from who does not keep the accounts", () => {
  const one = sync(base(), data()).state;
  one.admins.push({
    id: "coach",
    name: "Coach",
    email: "coach@example.com",
    role: "admin",
    status: "active",
    permissions: ["students.all", "plans"],
  });
  const seen = only(projectState(one, staffScope(one, "coach")));
  assert.equal(seen.guidedSubscriptions[0].price, 0);
  assert.equal(seen.guidedSubscriptions[0].payments[0].amount, 0);
  assert.equal(seen.guidedSubscriptions[0].status, "active");
});

test("a payment just after midnight is invoiced on its Italian day and month", () => {
  const date = "2027-01-31T23:30:00.000Z";
  const { state } = sync(
    base(),
    data({ payments: [{ ...first, date }], startedAt: date }),
    date,
  );
  assert.equal(romeDay(date), "2027-02-01");
  assert.equal(onlineMonth(state, "2027-01").guided.length, 0);
  assert.equal(onlineMonth(state, "2027-02").guided[0].date, date);
});
