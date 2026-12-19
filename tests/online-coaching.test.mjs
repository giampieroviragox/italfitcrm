import assert from "node:assert/strict";
import test from "node:test";
import {
  applyCoachingCommand,
  assignmentCoachId,
  assignmentsInPeriod,
  coachingCommand,
  coachingPrices,
  currentSubscription,
  defaultEndDate,
  defaultPlanCoachId,
  subscriptionForMonth,
  subscriptionStatus,
} from "../src/modules/crm/online-coaching.ts";
import { isCrmState } from "../src/modules/crm/schema.ts";
import { mutationState } from "../src/modules/crm/mutation.ts";
import { prepareTransition } from "../src/modules/crm/transition.ts";
import { studentProjection } from "../src/modules/crm/student-portal-model.ts";
import { validateStaffUpdate } from "../src/modules/crm/server/validation.ts";

const now = new Date("2026-11-17T10:00:00Z");
const owner = { role: "owner", record_id: "owner" };
const state = () => ({
  version: 1,
  students: ["a", "b"].map((id) => ({
    id,
    firstName: id,
    lastName: "Test",
    email: `${id}@example.com`,
    status: "active",
    tierId: "online",
    joinedAt: "2026-10-01",
    coach: "",
    tags: [],
    properties: {},
  })),
  tiers: [{ id: "online", name: "Online", description: "", archived: false }],
  properties: [],
  admins: [
    {
      id: "owner",
      name: "Giorgio Galbiati",
      email: "owner@example.com",
      role: "owner",
      status: "active",
    },
    {
      id: "marta",
      name: "Marta",
      email: "marta@example.com",
      role: "admin",
      status: "active",
    },
  ],
});
const subscription = (overrides = {}) => ({
  durationMonths: 3,
  startsOn: "2026-11-17",
  endsOn: "2027-02-16",
  coachId: "marta",
  price: coachingPrices[3],
  ...overrides,
});
const create = (input = state(), overrides = {}) =>
  applyCoachingCommand(
    input,
    {
      action: "create",
      studentId: "a",
      subscription: subscription(overrides),
    },
    now,
  );

test("la scadenza predefinita copre i programmi acquistati, 4 settimane ciascuno", () => {
  // N programmi da 4 settimane: il pacchetto finisce con l'ultimo ciclo.
  assert.equal(defaultEndDate("2026-11-16", 3), "2027-02-07");
  assert.equal(defaultEndDate("2026-11-16", 6), "2027-05-02");
  assert.equal(defaultEndDate("2026-11-16", 12), "2027-10-17");
  assert.equal(defaultEndDate("2026-01-05", 12), "2026-12-06");
  // Un rinnovo che parte il giorno dopo è il ciclo successivo.
  assert.equal(defaultEndDate("2026-11-30", 3), "2027-02-21");
  assert.deepEqual(coachingPrices, { 3: 39000, 6: 69000, 12: 129000 });
});

test("lo stato dipende dal giorno a Roma e segnala la scadenza nelle ultime due settimane", () => {
  const s = subscription();
  assert.equal(subscriptionStatus(s, "2026-11-16"), "upcoming");
  assert.equal(subscriptionStatus(s, "2026-11-17"), "active");
  assert.equal(subscriptionStatus(s, "2027-02-02"), "active");
  assert.equal(subscriptionStatus(s, "2027-02-03"), "expiring");
  assert.equal(subscriptionStatus(s, "2027-02-16"), "expiring");
  assert.equal(subscriptionStatus(s, "2027-02-17"), "expired");
});

test("l’admin crea un abbonamento con date, coach e prezzo personalizzati", () => {
  const result = create(state(), {
    durationMonths: 12,
    startsOn: "2026-11-20",
    endsOn: "2027-12-31",
    price: 120000,
  });
  const [saved] = result.students[0].onlineSubscriptions;
  assert.equal(saved.durationMonths, 12);
  assert.equal(saved.startsOn, "2026-11-20");
  assert.equal(saved.endsOn, "2027-12-31");
  assert.equal(saved.coachId, "marta");
  assert.equal(saved.price, 120000);
  assert.equal(saved.createdAt, now.toISOString());
  assert.ok(isCrmState(result));
  assert.equal(result.students[1].onlineSubscriptions, undefined);
});

test("il server rifiuta date incoerenti, coach sconosciuti, sovrapposizioni e studenti archiviati", () => {
  assert.throws(
    () => create(state(), { endsOn: "2026-11-01" }),
    /successiva alla data di inizio/,
  );
  assert.throws(() => create(state(), { coachId: "ghost" }), /coach del team/);
  const first = create();
  assert.throws(
    () => create(first, { startsOn: "2027-02-16", endsOn: "2027-05-15" }),
    /si sovrappone/,
  );
  const renewal = create(first, {
    startsOn: "2027-02-17",
    endsOn: "2027-05-16",
  });
  assert.equal(renewal.students[0].onlineSubscriptions.length, 2);
  const archived = state();
  archived.students[0].archived = true;
  assert.throws(() => create(archived), /Ripristina/);
  assert.equal(
    coachingCommand.safeParse({
      action: "create",
      studentId: "a",
      subscription: subscription({ durationMonths: 4 }),
    }).success,
    false,
  );
});

test("modifica e rimozione agiscono solo sull’abbonamento scelto", () => {
  const first = create();
  const id = first.students[0].onlineSubscriptions[0].id;
  const updated = applyCoachingCommand(first, {
    action: "update",
    studentId: "a",
    subscriptionId: id,
    subscription: subscription({ coachId: "owner", endsOn: "2027-03-01" }),
  });
  const [s] = updated.students[0].onlineSubscriptions;
  assert.equal(s.id, id);
  assert.equal(s.coachId, "owner");
  assert.equal(s.endsOn, "2027-03-01");
  assert.throws(
    () =>
      applyCoachingCommand(first, {
        action: "archive",
        studentId: "a",
        subscriptionId: "missing",
      }),
    /non esiste più/,
  );
  const removed = applyCoachingCommand(first, {
    action: "archive",
    studentId: "a",
    subscriptionId: id,
  });
  assert.deepEqual(removed.students[0].onlineSubscriptions, []);
});

test("la cronologia registra creazione, modifica e archiviazione", () => {
  const base = prepareTransition(state(), state());
  const created = prepareTransition(base, create(base));
  const history = created.students[0].history;
  assert.equal(history.at(-1).text, "Abbonamento Coaching online creato");
  assert.ok(
    history.at(-1).details.some((d) => d.includes("Coach predefinito: Marta")),
  );
  const id = created.students[0].onlineSubscriptions[0].id;
  const updated = prepareTransition(
    created,
    applyCoachingCommand(created, {
      action: "update",
      studentId: "a",
      subscriptionId: id,
      subscription: subscription({ coachId: "owner" }),
    }),
  );
  assert.deepEqual(updated.students[0].history.at(-1).details, [
    "Coach predefinito: Marta → Giorgio Galbiati",
  ]);
  const removed = prepareTransition(
    updated,
    applyCoachingCommand(updated, {
      action: "archive",
      studentId: "a",
      subscriptionId: id,
    }),
  );
  assert.equal(
    removed.students[0].history.at(-1).text,
    "Abbonamento Coaching online archiviato",
  );
});

test("gli abbonamenti si modificano solo dall’API dedicata", () => {
  const saved = create();
  const payload = structuredClone(saved);
  payload.students[0].onlineSubscriptions = [];
  payload.students[1].onlineSubscriptions =
    saved.students[0].onlineSubscriptions;
  const edited = validateStaffUpdate(saved, payload, owner);
  assert.deepEqual(
    edited.students[0].onlineSubscriptions,
    saved.students[0].onlineSubscriptions,
  );
  assert.equal(edited.students[1].onlineSubscriptions, undefined);
  assert.equal(
    mutationState(saved, saved).students[0].onlineSubscriptions,
    undefined,
  );
});

test("lo studente vede l’abbonamento corrente senza prezzo né ID del coach", () => {
  const saved = create();
  const { coaching } = studentProjection(saved, "a");
  assert.equal(coaching.durationMonths, 3);
  assert.equal(coaching.coachName, "Giorgio Galbiati");
  assert.equal(saved.students[0].onlineSubscriptions[0].coachId, "marta");
  assert.equal(coaching.endsOn, "2027-02-16");
  assert.equal("price" in coaching, false);
  assert.equal("coachId" in coaching, false);
  assert.equal(studentProjection(saved, "b").coaching, undefined);
});

test("abbonamento corrente e piani assegnati nel periodo", () => {
  const list = [
    {
      ...subscription(),
      id: "old",
      startsOn: "2026-05-01",
      endsOn: "2026-07-31",
    },
    { ...subscription(), id: "now" },
    {
      ...subscription(),
      id: "next",
      startsOn: "2027-02-17",
      endsOn: "2027-05-16",
    },
  ];
  assert.equal(currentSubscription(list, "2026-12-01").id, "now");
  assert.equal(currentSubscription(list, "2026-09-01").id, "now");
  assert.equal(currentSubscription(list, "2027-06-01").id, "next");
  assert.equal(currentSubscription([], "2026-12-01"), undefined);
  const assignments = ["2026-10", "2026-11", "2026-12", "2027-03"].map(
    (month) => ({ id: month, studentId: "a", month }),
  );
  assert.deepEqual(
    assignmentsInPeriod(assignments, "a", subscription()).map((a) => a.month),
    ["2026-11", "2026-12"],
  );
});

const sessions = [
  {
    id: "session",
    name: "Sessione A",
    exercises: [
      {
        id: "exercise",
        name: "Squat",
        sets: 3,
        reps: "10",
        restSeconds: 60,
        notes: "",
      },
    ],
  },
];
const assignment = (month, extra = {}) => ({
  id: `plan-${month}`,
  studentId: "a",
  planId: "plan",
  month,
  createdAt: "2026-11-17T10:00:00Z",
  snapshot: { title: "Piano A", description: "", sessions },
  ...extra,
});
/** Student "a": 12 months with Marta from 17 Nov 2026, reference coach Giorgio. */
const withPlans = (assignments = []) => {
  const base = create(state(), {
    durationMonths: 12,
    endsOn: "2027-11-16",
  });
  base.tiers[0].entitlements = {
    plans: true,
    lessons: false,
    monthlyBookingLimit: null,
  };
  base.students[0].coach = "Giorgio Galbiati";
  base.plans = [
    {
      id: "plan",
      title: "Piano A",
      description: "",
      status: "published",
      sessions,
    },
  ];
  base.assignments = assignments;
  return prepareTransition(base, base);
};

test("il coach predefinito del piano è quello dell’abbonamento del mese, poi quello di riferimento", () => {
  const s = withPlans();
  const student = s.students[0];
  assert.equal(defaultPlanCoachId(s, student, "2026-12"), "marta");
  assert.equal(defaultPlanCoachId(s, student, "2026-11"), "marta");
  assert.equal(defaultPlanCoachId(s, student, "2028-01"), "owner");
  // Senza abbonamento né coach in scheda vale Giorgio, come nel resto del CRM.
  assert.equal(defaultPlanCoachId(s, s.students[1], "2026-12"), "owner");
  // Al cambio di abbonamento conta quello in corso a metà mese.
  const list = [
    subscription({ coachId: "owner" }),
    subscription({
      startsOn: "2027-02-17",
      endsOn: "2027-05-16",
      coachId: "marta",
    }),
  ].map((x, i) => ({ ...x, id: String(i), createdAt: now.toISOString() }));
  assert.equal(subscriptionForMonth(list, "2027-02").coachId, "owner");
  assert.equal(subscriptionForMonth(list, "2027-03").coachId, "marta");
});

test("ogni piano mensile può avere un coach diverso da quello dell’abbonamento", () => {
  const s = withPlans([
    assignment("2027-08"),
    assignment("2027-09", { coachId: "owner" }),
  ]);
  assert.equal(assignmentCoachId(s, s.assignments[0]), "marta");
  assert.equal(assignmentCoachId(s, s.assignments[1]), "owner");
  const { assignments, coach } = studentProjection(s, "a");
  assert.equal(assignments.length, 2);
  assert.ok(assignments.every((a) => !("coachId" in a)));
  assert.equal(s.assignments[1].coachId, "owner");
  assert.equal(coach.name, "Giorgio Galbiati");
  assert.equal(coach.avatarUrl, "/coaches/giorgio-galbiati.jpg");
});

test("il cambio di coach di un piano è validato e registrato in cronologia", () => {
  const s = withPlans([assignment("2027-08")]);
  const ghost = structuredClone(s);
  ghost.assignments[0].coachId = "ghost";
  assert.throws(() => prepareTransition(s, ghost), /non fa parte del team/);
  // Anche con il piano archiviato si può correggere il coach.
  const archived = structuredClone(s);
  archived.plans[0].status = "archived";
  const base = prepareTransition(s, archived);
  const moved = structuredClone(base);
  moved.assignments[0].coachId = "owner";
  const saved = prepareTransition(base, moved);
  const event = saved.students[0].history.at(-1);
  assert.equal(event.text, "Coach del piano aggiornato");
  assert.deepEqual(event.details, [
    "Piano: “Piano A” · mese 2027-08",
    "Coach: Marta → Giorgio Galbiati",
  ]);
  const content = structuredClone(saved);
  content.assignments[0].snapshot.title = "Piano B";
  assert.throws(() => prepareTransition(saved, content), /pubblicati/);
});

test("l’incasso si registra nel giorno scelto e conta nel mese in cui è arrivato", async () => {
  const { defaultPaymentDay, paymentTimestamp, submitOnlineReceipt } =
    await import("../src/modules/crm/online-coaching.ts");
  const { onlineMonth } = await import("../src/modules/crm/accounting.ts");
  const created = create(state(), {
    startsOn: "2026-11-02",
    endsOn: "2027-05-01",
    durationMonths: 6,
    price: coachingPrices[6],
  });
  const sub = created.students[0].onlineSubscriptions[0];
  // Il primo incasso propone l’inizio del pacchetto, i successivi la data di oggi.
  assert.equal(defaultPaymentDay(sub, "2026-11-17"), "2026-11-02");
  assert.equal(
    defaultPaymentDay({ ...sub, startsOn: "2026-12-07" }, "2026-11-17"),
    "2026-11-17",
  );
  const pay = (s, extra) =>
    applyCoachingCommand(
      s,
      {
        action: "payment",
        studentId: "a",
        subscriptionId: sub.id,
        amount: 30_000,
        ...extra,
      },
      now,
    );
  const paid = pay(created, { paidOn: "2026-10-29" });
  const [payment] = paid.students[0].onlineSubscriptions[0].payments;
  assert.equal(payment.date, "2026-10-29T11:00:00.000Z");
  assert.equal(onlineMonth(paid, "2026-10").collected, 30_000);
  assert.equal(onlineMonth(paid, "2026-11").collected, 0);
  assert.equal(
    defaultPaymentDay(paid.students[0].onlineSubscriptions[0], "2026-11-17"),
    "2026-11-17",
  );
  // Senza data, o con la data di oggi, resta l’orario della registrazione.
  assert.equal(
    pay(created, {}).students[0].onlineSubscriptions[0].payments[0].date,
    now.toISOString(),
  );
  assert.equal(paymentTimestamp("2026-11-17", now), now.toISOString());
  assert.throws(() => pay(created, { paidOn: "2026-11-18" }), /futuro/);
  assert.equal(
    coachingCommand.safeParse({
      action: "payment",
      studentId: "a",
      subscriptionId: sub.id,
      amount: 100,
      paidOn: "2026-02-30",
    }).success,
    false,
  );
  // Una ricevuta approvata conta nel giorno in cui lo studente ha pagato.
  const sent = submitOnlineReceipt(
    created,
    "a",
    { amount: 69_000, method: "bonifico", paidOn: "2026-10-30", note: "" },
    { path: "a/r.webp", name: "r.webp", type: "image/webp", size: 10 },
    "2026-11-17",
    now,
    "r1",
  );
  const approved = applyCoachingCommand(
    sent,
    { action: "review", studentId: "a", receiptId: "r1", decision: "approve" },
    now,
  );
  assert.equal(
    approved.students[0].onlineSubscriptions[0].payments[0].date,
    "2026-10-30T11:00:00.000Z",
  );
  assert.equal(onlineMonth(approved, "2026-10").collected, 69_000);
});

test("la data di un incasso registrato si corregge e resta in cronologia", () => {
  const base = prepareTransition(state(), state());
  const created = prepareTransition(
    base,
    create(base, {
      startsOn: "2026-11-02",
      endsOn: "2027-05-01",
      durationMonths: 6,
      price: coachingPrices[6],
    }),
  );
  const sub = created.students[0].onlineSubscriptions[0];
  const paid = prepareTransition(
    created,
    applyCoachingCommand(
      created,
      {
        action: "payment",
        studentId: "a",
        subscriptionId: sub.id,
        amount: 69_000,
      },
      now,
    ),
  );
  const [payment] = paid.students[0].onlineSubscriptions[0].payments;
  const fix = (s, extra = {}) =>
    applyCoachingCommand(
      s,
      {
        action: "paymentDate",
        studentId: "a",
        subscriptionId: sub.id,
        at: payment.date,
        amount: 69_000,
        paidOn: "2026-10-29",
        ...extra,
      },
      now,
    );
  const fixed = prepareTransition(paid, fix(paid));
  const [moved] = fixed.students[0].onlineSubscriptions[0].payments;
  assert.equal(moved.date, "2026-10-29T11:00:00.000Z");
  assert.equal(moved.amount, 69_000);
  assert.equal(fixed.students[0].history.at(-1).text, "Data incasso corretta");
  assert.match(
    fixed.students[0].history.at(-1).details[1],
    /17 nov 2026 → 29 ott 2026/,
  );
  // Un incasso già spostato o cambiato non si trova più con i dati vecchi.
  assert.throws(() => fix(fixed), /non esiste più/);
  assert.throws(() => fix(paid, { amount: 100 }), /non esiste più/);
  assert.throws(() => fix(paid, { paidOn: "2026-11-18" }), /futuro/);
  // Lo stesso giorno non cambia nulla.
  assert.equal(fix(paid, { paidOn: "2026-11-17" }), paid);
});

test("un pacchetto già rinnovato non è più «in chiusura»", async () => {
  const { renewedUntil } =
    await import("../src/modules/crm/online-coaching.ts");
  const sub = (startsOn, endsOn) => ({ id: startsOn, startsOn, endsOn });
  const current = sub("2026-09-21", "2026-12-13");
  assert.equal(renewedUntil([current], current), undefined);
  assert.equal(
    renewedUntil([current, sub("2026-12-14", "2027-03-07")], current),
    "2027-03-07",
  );
  // Rinnovo dopo una pausa lunga: il pacchetto in corso si chiude davvero.
  assert.equal(
    renewedUntil([current, sub("2027-01-11", "2027-04-04")], current),
    undefined,
  );
});

test("un pacchetto contiene un programma per mese, nell'ordine dei cicli", async () => {
  const { packageSlots, packagePlace } =
    await import("../src/modules/crm/online-coaching.ts");
  const s = {
    id: "s",
    startsOn: "2026-12-14",
    endsOn: "2027-03-07",
    durationMonths: 3,
  };
  const a = (id, startsOn, endsOn) => ({
    id,
    studentId: "x",
    planId: id,
    month: startsOn.slice(0, 7),
    createdAt: "",
    startsOn,
    endsOn,
    snapshot: { title: id, sessions: [] },
  });
  const first = a("p1", "2026-12-14", "2027-01-10");
  const slots = packageSlots([first], "x", s);
  assert.deepEqual(
    slots.map((x) => [x.number, x.startsOn, x.endsOn, x.assignment?.id]),
    [
      [1, "2026-12-14", "2027-01-10", "p1"],
      [2, "2027-01-11", "2027-02-07", undefined],
      [3, "2027-02-08", "2027-03-07", undefined],
    ],
  );
  assert.deepEqual(packagePlace(first, [first], [s]), {
    number: 1,
    total: 3,
    durationMonths: 3,
  });
  // Plans delivered before the CRM come first.
  const second = a("p2", "2027-01-11", "2027-02-07");
  assert.equal(
    packagePlace(second, [second], [{ ...s, plansBefore: 1 }]).number,
    2,
  );
});

test("rinominare un coach aggiorna studenti e lezioni collegati per nome", async () => {
  const { renameCoach } = await import("../src/modules/crm/student-coach.ts");
  const state = {
    students: [
      { id: "a", coach: "Marta Rossi" },
      { id: "b", coach: "Giorgio" },
    ],
    lessons: [{ id: "l", coach: "marta rossi" }],
  };
  const next = renameCoach(state, "Marta Rossi", "Marta Bianchi");
  assert.deepEqual(
    next.students.map((s) => s.coach),
    ["Marta Bianchi", "Giorgio"],
  );
  assert.equal(next.lessons[0].coach, "Marta Bianchi");
  assert.equal(renameCoach(state, "Marta Rossi", "marta rossi"), state);
});
