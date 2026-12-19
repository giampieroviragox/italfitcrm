import assert from "node:assert/strict";
import test from "node:test";
import {
  bookedCharges,
  bookedFromPacks,
  countFinishedLessons,
  expectedCharge,
} from "../src/modules/crm/lesson-accrual.ts";
import {
  advanceAmount,
  applyWalletCommand,
  outstandingAmount,
  remainingCredit,
} from "../src/modules/crm/lesson-wallet.ts";
import { prepareTransition } from "../src/modules/crm/transition.ts";
import { studentProjection } from "../src/modules/crm/student-portal-model.ts";
import { upcomingReminders } from "../src/modules/crm/reminders.ts";
import { defaultPriceList, packCredit } from "../src/modules/crm/price-list.ts";

const milanoPrivateCredit = packCredit(defaultPriceList.packs[0]);

const now = new Date("2026-12-18T22:00:00Z");
const pack = (quantity = 660) => ({
  credits: [
    {
      ...milanoPrivateCredit,
      quantity,
      id: "pack",
      purchasedAt: "2026-12-01T10:00:00.000Z",
      expiresAt: "2027-12-01",
      payments: [],
    },
  ],
  lessons: [],
});
const lesson = (id, startsAt, extra = {}) => ({
  id,
  title: id,
  startsAt,
  durationMinutes: 60,
  capacity: 4,
  coach: "Coach",
  location: "Milano",
  cancelled: false,
  ...extra,
});
const state = (lessons, enrolled, wallets = {}) => ({
  version: 1,
  students: ["a", "b", "c"].map((id) => ({
    id,
    firstName: id.toUpperCase(),
    lastName: "Test",
    email: `${id}@example.com`,
    status: "active",
    tierId: "studio",
    joinedAt: "2026-10-01",
    coach: "",
    tags: [],
    properties: {},
    ...(wallets[id] ? { lessonWallet: wallets[id] } : {}),
  })),
  tiers: [
    {
      id: "studio",
      name: "Sede",
      description: "",
      archived: false,
      entitlements: { plans: false, lessons: true, monthlyBookingLimit: null },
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
  lessons,
  bookings: Object.entries(enrolled).flatMap(([lessonId, ids]) =>
    ids.map((studentId) => ({
      id: `${lessonId}-${studentId}`,
      lessonId,
      studentId,
      createdAt: "2026-12-01T10:00:00Z",
      cancelled: false,
    })),
  ),
});
const period = { availability: { adminId: "owner" } };
const wallet = (s, id) => s.students.find((x) => x.id === id).lessonWallet;

test("a fine giornata l’individuale scala dal pacchetto e il gruppo si paga in più", () => {
  const input = state(
    [
      lesson("singola", "2026-12-18T09:00:00Z"),
      lesson("gruppo", "2026-12-18T17:00:00Z", period),
      lesson("domani", "2026-12-19T09:00:00Z"),
    ],
    { singola: ["a"], gruppo: ["a", "b", "c"], domani: ["a"] },
    { a: pack() },
  );
  const run = countFinishedLessons(input, now);
  assert.deepEqual(run.counted, ["singola", "gruppo"]);
  assert.deepEqual(run.skipped, []);
  const a = wallet(run.state, "a");
  assert.equal(a.lessons.length, 2);
  // Una sola ora tolta dal pacchetto: il gruppo è un extra a listino.
  assert.equal(remainingCredit(a, a.credits[0]), 600);
  assert.equal(a.lessons.find((l) => l.id === "singola").price, 0);
  assert.equal(a.lessons.find((l) => l.id === "gruppo").price, 4000);
  assert.equal(a.lessons.find((l) => l.id === "gruppo").creditId, undefined);
  assert.equal(wallet(run.state, "b").lessons[0].price, 4000);
  assert.equal(run.state.lessons[0].settlement.auto, true);
  assert.equal(run.state.lessons[2].settlement, undefined);
  // Il risultato è valido per il CRM e ripetere il conteggio non aggiunge niente.
  const saved = prepareTransition(input, run.state);
  assert.deepEqual(
    saved.students[0].history.map((h) => h.text),
    ["Lezione svolta registrata", "Lezione svolta registrata"],
  );
  assert.deepEqual(countFinishedLessons(saved, now).counted, []);
});

test("una fascia è di gruppo finché altri possono iscriversi, poi con uno solo è individuale", () => {
  const w = pack();
  const slot = lesson("g", "2026-12-18T09:00:00Z", period);
  // Prima della lezione: di gruppo, nessuna ora impegnata nel pacchetto.
  assert.deepEqual(expectedCharge(defaultPriceList, slot, w, 1), {
    from: "price",
    group: true,
    price: 7000,
  });
  assert.equal(expectedCharge(defaultPriceList, slot, w, 1, true).from, "pack");
  const run = countFinishedLessons(state([slot], { g: ["a"] }, { a: w }), now);
  assert.equal(remainingCredit(wallet(run.state, "a"), w.credits[0]), 600);
  // Senza pacchetto resta da pagare al prezzo individuale.
  const alone = countFinishedLessons(state([slot], { g: ["b"] }), now);
  assert.equal(wallet(alone.state, "b").lessons[0].price, 7000);
});

test("con l’amica, con prezzo scelto o a pacchetto finito la lezione si paga", () => {
  const w = pack();
  const own = lesson("x", "2026-12-18T09:00:00Z");
  assert.deepEqual(expectedCharge(defaultPriceList, own, w, 2), {
    from: "price",
    group: true,
    price: 5000,
  });
  assert.deepEqual(
    expectedCharge(
      defaultPriceList,
      { ...own, billing: { from: "price", price: 5500 } },
      w,
      1,
    ),
    { from: "price", group: false, price: 5500 },
  );
  // Un’ora nel pacchetto e due lezioni lo stesso giorno: la seconda è in più.
  const run = countFinishedLessons(
    state(
      [own, lesson("y", "2026-12-18T11:00:00Z")],
      { x: ["a"], y: ["a"] },
      { a: pack(60) },
    ),
    now,
  );
  const a = wallet(run.state, "a");
  assert.equal(a.lessons[0].creditId, "pack");
  assert.equal(a.lessons[1].price, 7000);
});

test("le ore prenotate si vedono prima della lezione e non si contano due volte", () => {
  const input = state(
    [
      lesson("l1", "2090-01-10T09:00:00Z"),
      lesson("l2", "2090-01-11T09:00:00Z"),
      lesson("l3", "2090-01-12T09:00:00Z", { cancelled: true }),
    ],
    { l1: ["a"], l2: ["a"], l3: ["a"] },
    { a: pack(60) },
  );
  const { charges } = bookedCharges(input, input.students[0]);
  assert.equal(charges.get("l1").from, "pack");
  assert.deepEqual(charges.get("l2"), {
    from: "price",
    group: false,
    price: 7000,
  });
  assert.equal(charges.has("l3"), false);
  assert.deepEqual(bookedFromPacks(charges.values()), {
    minutes: 60,
    lessons: 0,
  });
  // Lo studente vede il costo delle sue lezioni, non gli accordi degli altri.
  input.lessons[0].billing = { from: "price", price: 4500 };
  const mine = studentProjection(input, "a").lessons;
  assert.equal(mine.find((l) => l.id === "l1").charge.price, 4500);
  const others = studentProjection(input, "b").lessons;
  assert.equal(others.find((l) => l.id === "l1").charge, undefined);
});

test("senza sede o prezzo la lezione resta al team, con un promemoria", () => {
  const recent = (hours) =>
    new Date(Date.now() - hours * 3_600_000).toISOString();
  const input = state(
    [
      lesson("sala", recent(50), { location: "Sala principale" }),
      lesson("lunga", recent(30), { durationMinutes: 90 }),
      lesson("vecchia", recent(24 * 40)),
    ],
    { sala: ["a"], lunga: ["b"], vecchia: ["c"] },
  );
  const run = countFinishedLessons(input);
  assert.deepEqual(run.counted, []);
  assert.deepEqual(run.skipped, ["sala", "lunga"]);
  const today = new Date().toISOString().slice(0, 10);
  assert.deepEqual(
    upcomingReminders(input, today)
      .filter((r) => r.kind === "lesson")
      .map((r) => r.id),
    ["lesson:sala", "lesson:lunga"],
  );
});

test("correggere le presenze rende l’ora al pacchetto e conserva gli incassi", () => {
  const input = state(
    [lesson("l", "2026-12-18T09:00:00Z")],
    { l: ["a", "b"] },
    { a: pack() },
  );
  const { state: counted } = countFinishedLessons(input, now);
  assert.equal(wallet(counted, "a").lessons[0].price, 5000);
  const fix = (s, present, extra = {}) =>
    applyWalletCommand(
      s,
      {
        action: "settle",
        correct: true,
        lessonId: "l",
        venue: "milano",
        roster: ["a", "b"].map((id) => ({
          bookingId: `l-${id}`,
          present: present.includes(id),
          ...(extra[id] ? { creditId: extra[id] } : {}),
        })),
      },
      now,
    );
  // L’amica non è venuta: la lezione diventa individuale e scala un’ora.
  const solo = fix(counted, ["a"], { a: "pack" });
  assert.equal(remainingCredit(wallet(solo, "a"), pack().credits[0]), 600);
  assert.deepEqual(wallet(solo, "b").lessons, []);
  assert.equal(solo.lessons[0].settlement.auto, undefined);
  prepareTransition(counted, solo);
  // Nessuno è venuto: niente addebiti e pacchetto intero.
  const none = fix(solo, []);
  assert.equal(remainingCredit(wallet(none, "a"), pack().credits[0]), 660);
  // Chi aveva già pagato e non c'era conserva i soldi come acconto.
  const paid = applyWalletCommand(
    counted,
    {
      action: "payment",
      studentId: "b",
      category: "lesson",
      targetId: "l",
      amount: 5000,
    },
    now,
  );
  const gone = wallet(fix(paid, ["a"], { a: "pack" }), "b");
  assert.deepEqual(gone.lessons, []);
  assert.equal(advanceAmount(gone), 5000);
  assert.equal(outstandingAmount(wallet(fix(paid, ["a", "b"]), "b")), 0);
  assert.throws(() => fix(input, ["a"]), /ancora un consuntivo/);
});
