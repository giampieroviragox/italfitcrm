import assert from "node:assert/strict";
import test from "node:test";
import {
  coachedStudentIds,
  memberPermissions,
  projectState,
  restrictUpdate,
  seesPrivate,
  staffScope,
} from "../src/modules/crm/permissions.ts";
import { validateStaffUpdate } from "../src/modules/crm/server/validation.ts";
import { chatAudience, staffSeesChat } from "../src/modules/crm/chat.ts";
import { isCrmState } from "../src/modules/crm/schema.ts";
import {
  applyCoachingCommand,
  coachingPrices,
  defaultPlanCoachId,
} from "../src/modules/crm/online-coaching.ts";
import {
  compensations,
  lessonsMonth,
  onlineMonth,
  planRows,
  planValue,
} from "../src/modules/crm/accounting.ts";

const sessions = [
  {
    id: "s",
    name: "A",
    exercises: [
      {
        id: "e",
        name: "Squat",
        sets: 3,
        reps: "5",
        restSeconds: 60,
        notes: "",
      },
    ],
  },
];
const student = (id, extra = {}) => ({
  id,
  firstName: id,
  lastName: "Test",
  email: `${id}@example.com`,
  status: "active",
  tierId: "online",
  joinedAt: "2026-10-01",
  coach: "Giorgio Galbiati",
  properties: {},
  ...extra,
});
const sub = (id, coachId, extra = {}) => ({
  id,
  durationMonths: 3,
  startsOn: "2026-11-01",
  endsOn: "2027-01-31",
  coachId,
  price: coachingPrices[3],
  createdAt: "2026-11-01T10:00:00.000Z",
  ...extra,
});
const assignment = (id, studentId, extra = {}) => ({
  id,
  studentId,
  planId: "plan",
  month: "2026-11",
  createdAt: "2026-11-01T10:00:00.000Z",
  snapshot: { title: "Forza", description: "", sessions },
  ...extra,
});
const state = () => ({
  version: 1,
  tiers: [
    {
      id: "online",
      name: "Online",
      description: "",
      archived: false,
      entitlements: { plans: true, lessons: true, monthlyBookingLimit: null },
    },
  ],
  properties: [],
  admins: [
    {
      id: "giorgio",
      name: "Giorgio Galbiati",
      email: "g@example.com",
      role: "owner",
      status: "active",
    },
    {
      id: "annalisa",
      name: "Annalisa",
      email: "a@example.com",
      role: "admin",
      status: "active",
      teamRole: "admin",
    },
    {
      id: "marta",
      name: "Marta",
      email: "m@example.com",
      role: "admin",
      status: "active",
      teamRole: "coach",
      compensationFees: { 3: 3000, 6: 2500, 12: 1500 },
    },
  ],
  students: [
    student("anna", {
      onlineSubscriptions: [
        sub("sa", "giorgio", {
          payments: [{ amount: 20000, date: "2026-11-05T10:00:00.000Z" }],
        }),
      ],
      lessonWallet: {
        credits: [],
        lessons: [
          {
            id: "manual-1",
            title: "1:1",
            startsAt: "2026-11-10T17:00:00.000Z",
            minutes: 60,
            price: 7000,
            venue: "milano",
            participants: 1,
            payments: [{ amount: 7000, date: "2026-11-10T19:00:00.000Z" }],
          },
          {
            id: "g1",
            title: "Gruppo",
            startsAt: "2026-11-12T18:00:00.000Z",
            minutes: 60,
            price: 2000,
            venue: "monza",
            participants: 3,
            payments: [],
          },
        ],
      },
    }),
    student("luca", {
      coach: "Marta",
      onlineSubscriptions: [
        sub("sl", "marta", {
          durationMonths: 6,
          endsOn: "2027-04-30",
          price: coachingPrices[6],
        }),
      ],
    }),
    student("sara"),
  ],
  plans: [
    {
      id: "plan",
      title: "Forza",
      description: "",
      status: "published",
      sessions,
    },
  ],
  assignments: [
    assignment("p-anna", "anna", { coachId: "marta" }),
    assignment("p-luca", "luca"),
    assignment("p-sara", "sara"),
  ],
});

test("ruoli: super admin tutto, admin e coach dai preset, permessi personalizzati", () => {
  const s = state();
  assert.equal(memberPermissions(s.admins[0]).size, 12);
  const admin = memberPermissions(s.admins[1]);
  // Gli admin vedono tutto (18/12/2026); il team resta al super admin.
  assert.equal(admin.size, 12);
  assert.deepEqual(
    [...memberPermissions(s.admins[2])],
    ["students.private", "plans", "agenda"],
  );
  // I membri salvati prima dei ruoli restano admin.
  assert.ok(
    memberPermissions({ ...s.admins[1], teamRole: undefined }).has(
      "students.all",
    ),
  );
  assert.deepEqual(
    [
      ...memberPermissions({
        ...s.admins[2],
        permissions: ["plans", "lessons"],
      }),
    ],
    ["plans", "lessons"],
  );
  assert.ok(isCrmState(s));
  const bad = structuredClone(s);
  bad.admins[2].permissions = ["boh"];
  assert.equal(isCrmState(bad), false);
});

test("il coach vede solo i propri studenti, senza wallet né incassi", () => {
  const s = state();
  // Luca: coach di riferimento e abbonamento; Anna: piano seguito da Marta.
  assert.deepEqual([...coachedStudentIds(s, "marta")].sort(), ["anna", "luca"]);
  const view = projectState(s, staffScope(s, "marta"));
  assert.deepEqual(
    view.students.map((x) => x.id),
    ["anna", "luca"],
  );
  assert.deepEqual(
    view.assignments.map((a) => a.id),
    ["p-anna", "p-luca"],
  );
  assert.equal(view.students[0].lessonWallet, undefined);
  assert.deepEqual(view.students[0].onlineSubscriptions[0].payments, []);
  assert.equal(view.students[0].onlineSubscriptions[0].price, 39000);
  assert.equal(
    view.admins.find((a) => a.id === "marta").compensationFees[3],
    3000,
  );
  // L'admin vede tutto, compresi i pagamenti delle lezioni.
  const admin = projectState(s, staffScope(s, "annalisa"));
  assert.equal(admin.students.length, 3);
  assert.ok(admin.students[0].lessonWallet);
  assert.equal(admin.students[0].onlineSubscriptions[0].payments.length, 1);
  assert.equal(projectState(s, staffScope(s, "giorgio")), s);
});

test("la contabile vede gli incassi online di tutti, non salute, chat, lezioni e compensi", () => {
  const s = state();
  // Come il profilo di Annalisa: contabilità online e agenda del team.
  s.admins[1].permissions = ["students.all", "accounting.online", "agenda"];
  s.students[0].intake = { status: "submitted" };
  s.students[0].maxes = [
    {
      id: "m",
      exercise: "Back Squat",
      reps: 1,
      kg: 100,
      date: "2026-11-10",
      createdAt: "2026-11-10T10:00:00.000Z",
    },
  ];
  s.students[0].notes = [
    {
      id: "n",
      text: "Dolore al ginocchio",
      createdAt: "2026-11-10T10:00:00.000Z",
    },
  ];
  const scope = staffScope(s, "annalisa");
  const view = projectState(s, scope);
  const anna = view.students.find((x) => x.id === "anna");
  assert.equal(view.students.length, 3);
  assert.equal(anna.onlineSubscriptions[0].payments.length, 1);
  for (const key of ["intake", "maxes", "notes", "lessonWallet"])
    assert.equal(anna[key], undefined, key);
  // Le cifre di Marta non le arrivano, quindi nemmeno il compenso.
  assert.equal(
    view.admins.find((a) => a.id === "marta").compensationFees,
    undefined,
  );
  assert.equal(seesPrivate(scope, "anna"), false);
  assert.equal(seesPrivate(staffScope(s, "marta"), "anna"), true);
  assert.equal(seesPrivate(staffScope(s, "marta"), "sara"), false);
  const chat = {
    student: s.students[0],
    assignments: s.assignments,
    admins: s.admins,
    accounts: [
      { userId: "u-annalisa", role: "admin", recordId: "annalisa" },
      { userId: "u-marta", role: "admin", recordId: "marta" },
    ],
  };
  assert.equal(staffSeesChat(chat, "annalisa"), false);
  assert.deepEqual(chatAudience(chat), ["u-marta"]);
  // Quello che non vede non si perde quando lei salva qualcosa.
  delete s.students[0].intake;
  const kept = validateStaffUpdate(s, restrictUpdate(s, view, scope), {
    role: "admin",
    record_id: "annalisa",
  });
  assert.deepEqual(
    kept.students.find((x) => x.id === "anna").maxes,
    s.students[0].maxes,
  );
});

test("le scritture del coach rimettono i dati nascosti e rifiutano quelle fuori ruolo", () => {
  const s = state();
  const scope = staffScope(s, "marta");
  const view = projectState(s, scope);
  // Assegnare un piano a un proprio studente è consentito e nulla va perso.
  const ok = structuredClone(view);
  ok.assignments.push(assignment("p-luca-dic", "luca", { month: "2026-12" }));
  const merged = restrictUpdate(s, ok, scope);
  assert.deepEqual(merged.students.map((x) => x.id).sort(), [
    "anna",
    "luca",
    "sara",
  ]);
  assert.ok(merged.assignments.some((a) => a.id === "p-sara"));
  assert.ok(merged.assignments.some((a) => a.id === "p-luca-dic"));
  const saved = validateStaffUpdate(s, merged, {
    role: "admin",
    record_id: "marta",
  });
  assert.ok(saved.students.find((x) => x.id === "anna").lessonWallet);
  for (const [change, pattern] of [
    [(v) => (v.students[1].firstName = "Altro"), /schede studente/],
    [
      (v) => v.assignments.push(assignment("x", "sara", { month: "2026-12" })),
      /non segui/,
    ],
    [(v) => v.students.push(student("sara")), /non segui/],
    [(v) => (v.tiers[0].name = "Nuovo"), /tier/],
  ]) {
    const bad = structuredClone(view);
    change(bad);
    assert.throws(() => restrictUpdate(s, bad, scope), pattern);
  }
  // Solo il super admin cambia ruoli, permessi e compensi.
  const promote = structuredClone(s);
  promote.admins[2].teamRole = "admin";
  assert.throws(
    () =>
      validateStaffUpdate(s, promote, { role: "admin", record_id: "annalisa" }),
    /Solo il proprietario/,
  );
  assert.equal(
    validateStaffUpdate(s, promote, { role: "owner", record_id: "giorgio" })
      .admins[2].teamRole,
    "admin",
  );
});

test("incassi degli abbonamenti online: parziali, mai oltre il prezzo, registrati in cronologia", () => {
  const s = state();
  const pay = (amount) =>
    applyCoachingCommand(
      s,
      { action: "payment", studentId: "anna", subscriptionId: "sa", amount },
      new Date("2026-11-20T10:00:00Z"),
      "Annalisa",
    );
  const paid = pay(19000).students[0].onlineSubscriptions[0].payments;
  assert.deepEqual(paid.at(-1), {
    amount: 19000,
    date: "2026-11-20T10:00:00.000Z",
    by: "Annalisa",
  });
  assert.throws(() => pay(19001), /resta da incassare/);
});

test("contabilità: valore piani, compensi, online e lezioni del mese", () => {
  const s = state();
  assert.equal(planValue(s, s.assignments[0]), 13000);
  assert.equal(planValue(s, s.assignments[1]), 11500);
  assert.equal(planValue(s, s.assignments[2]), 0);
  const rows = planRows(s, "2026-11");
  assert.deepEqual(
    rows.map((r) => [r.studentId, r.coachId, r.value, r.compensation]),
    [
      ["anna", "marta", 13000, 3000],
      ["luca", "marta", 11500, 2500],
      ["sara", "giorgio", 0, 0],
    ],
  );
  const [marta] = compensations(s, "2026-11").filter(
    (c) => c.coachId === "marta",
  );
  assert.equal(marta.plans, 2);
  assert.equal(marta.compensation, 5500);
  const online = onlineMonth(s, "2026-11");
  assert.equal(online.activeSubscriptions, 2);
  assert.equal(online.sold, 39000 + 69000);
  assert.equal(online.collected, 20000);
  assert.equal(online.open, 19000 + 69000);
  const lessons = lessonsMonth(s, "2026-11");
  const milano = lessons.venues.find((v) => v.venue === "milano");
  const monza = lessons.venues.find((v) => v.venue === "monza");
  assert.equal(milano.individualLessons, 1);
  assert.equal(monza.groupLessons, 1);
  assert.equal(milano.accrued + monza.accrued, 9000);
  assert.equal(lessons.collected, 7000);
  assert.equal(lessons.open, 2000);
});

test("ricevute del Coaching online: invio, approvazione sugli abbonamenti più vecchi, visibilità", async () => {
  const { submitOnlineReceipt, coachingOutstanding } =
    await import("../src/modules/crm/online-coaching.ts");
  const s = state();
  // Anna: un abbonamento con 190 € aperti; ne aggiungo un secondo successivo.
  s.students[0].onlineSubscriptions.push(
    sub("sa2", "giorgio", { startsOn: "2027-02-01", endsOn: "2027-04-30" }),
  );
  assert.equal(coachingOutstanding(s.students[0]), 19000 + 39000);
  const input = {
    amount: 30000,
    method: "paypal",
    paidOn: "2026-11-16",
    note: "",
  };
  const file = {
    path: "anna/r.jpg",
    name: "r.jpg",
    type: "image/jpeg",
    size: 100,
  };
  assert.throws(
    () => submitOnlineReceipt(s, "anna", input, undefined, "2026-11-17"),
    /Allega/,
  );
  // Un rinnovo si può dichiarare prima che esista l'abbonamento: la ricevuta
  // aspetta e si approva solo quando c'è qualcosa da saldare.
  const early = submitOnlineReceipt(
    s,
    "sara",
    { ...input, what: "coaching" },
    file,
    "2026-11-17",
    new Date(),
    "r0",
  );
  assert.ok(isCrmState(early));
  assert.throws(
    () =>
      applyCoachingCommand(early, {
        action: "review",
        studentId: "sara",
        receiptId: "r0",
        decision: "approve",
      }),
    /crea prima il nuovo abbonamento/,
  );
  const sent = submitOnlineReceipt(
    s,
    "anna",
    input,
    file,
    "2026-11-17",
    new Date(),
    "r1",
  );
  assert.ok(isCrmState(sent));
  const approved = applyCoachingCommand(
    sent,
    {
      action: "review",
      studentId: "anna",
      receiptId: "r1",
      decision: "approve",
    },
    new Date("2026-11-18T10:00:00Z"),
    "Annalisa",
  );
  const [first, second] = approved.students[0].onlineSubscriptions;
  assert.deepEqual(first.payments.at(-1), {
    amount: 19000,
    // Il giorno dichiarato dallo studente, non quello della verifica.
    date: `${input.paidOn}T11:00:00.000Z`,
    by: "Annalisa",
    receiptId: "r1",
  });
  assert.equal(second.payments[0].amount, 11000);
  assert.equal(approved.students[0].onlineReceipts[0].status, "approved");
  assert.throws(
    () =>
      applyCoachingCommand(approved, {
        action: "review",
        studentId: "anna",
        receiptId: "r1",
        decision: "approve",
      }),
    /già stato verificato/,
  );
  // Il coach non vede le ricevute; lo staff non le riscrive dal salvataggio generico.
  assert.equal(
    projectState(sent, staffScope(sent, "marta")).students[0].onlineReceipts,
    undefined,
  );
  const payload = structuredClone(sent);
  payload.students[0].onlineReceipts = [];
  assert.equal(
    validateStaffUpdate(sent, payload, { role: "owner", record_id: "giorgio" })
      .students[0].onlineReceipts.length,
    1,
  );
});

test("il coach appartiene al singolo programma: lo decide l'admin, il compenso lo segue", () => {
  const s = state();
  // Sara non è seguita da Marta; riceve un pacchetto da 3 con Giorgio.
  s.students[2].onlineSubscriptions = [
    sub("ss", "giorgio", { startsOn: "2026-11-02", endsOn: "2027-01-24" }),
  ];
  s.assignments = s.assignments.filter((a) => a.id !== "p-sara");
  assert.equal(coachedStudentIds(s, "marta").has("sara"), false);
  const give = (state, number, coachId) =>
    applyCoachingCommand(state, {
      action: "programCoach",
      studentId: "sara",
      subscriptionId: "ss",
      number,
      coachId,
    });
  const next = give(s, 2, "marta");
  assert.ok(isCrmState(next));
  // Marta vede la cliente prima ancora che il programma esista.
  assert.ok(coachedStudentIds(next, "marta").has("sara"));
  const plan = (id, startsOn, extra) =>
    assignment(id, "sara", { month: startsOn.slice(0, 7), startsOn, ...extra });
  const sara = next.students[2];
  assert.equal(defaultPlanCoachId(next, sara, "2026-11-02"), "giorgio");
  next.assignments.push(
    plan("c1", "2026-11-02", {
      endsOn: "2026-11-29",
      coachId: "giorgio",
    }),
  );
  assert.equal(defaultPlanCoachId(next, sara, "2026-11-30"), "marta");
  next.assignments.push(plan("c2", "2026-11-30", { endsOn: "2026-12-27" }));
  assert.equal(defaultPlanCoachId(next, sara, "2026-12-28"), "giorgio");
  const row = planRows(next, "2026-11").find((r) => r.assignmentId === "c2");
  assert.deepEqual(
    [row.coachId, row.compensation, row.package],
    ["marta", 3000, { months: 3, number: 2 }],
  );
  // Cambiare il coach di un programma già dato cambia anche il piano.
  const back = give(next, 2, "giorgio");
  assert.equal(back.assignments.find((a) => a.id === "c2").coachId, "giorgio");
  assert.throws(() => give(next, 4, "marta"), /non esiste più/);
  // Marta non può prendersi un programma né darsene uno nuovo.
  const scope = staffScope(next, "marta");
  const view = projectState(next, scope);
  assert.doesNotThrow(() => restrictUpdate(next, view, scope));
  const taken = {
    ...view,
    assignments: view.assignments.map((a) =>
      a.id === "c1" ? { ...a, coachId: "marta" } : a,
    ),
  };
  assert.throws(
    () => restrictUpdate(next, taken, scope),
    /coach dei programmi/,
  );
  const third = (coachId) => ({
    ...view,
    assignments: [
      ...view.assignments,
      plan("c3", "2026-12-28", { endsOn: "2027-01-24", coachId }),
    ],
  });
  assert.throws(
    () => restrictUpdate(next, third("marta"), scope),
    /coach dei programmi/,
  );
  assert.doesNotThrow(() => restrictUpdate(next, third("giorgio"), scope));
});
