import assert from "node:assert/strict";
import test from "node:test";
import { planValue } from "../src/modules/crm/accounting.ts";

const sub = (price, durationMonths, startsOn = "2026-11-01") => ({
  id: "sub",
  startsOn,
  endsOn: "2027-02-01",
  price,
  durationMonths,
  payments: [],
});
const stateWith = (subscription) => ({
  students: [{ id: "anna", onlineSubscriptions: [subscription] }],
});
const monthly = (subscription, months) =>
  months.map((month) =>
    planValue(stateWith(subscription), { studentId: "anna", month }),
  );

test("il valore mensile di un piano somma sempre al prezzo dell'abbonamento", () => {
  // 100,00 € su 3 mesi: i centesimi che avanzano vanno ai primi mesi.
  const values = monthly(sub(10000, 3), ["2026-11", "2026-12", "2027-01"]);
  assert.deepEqual(values, [3334, 3333, 3333]);
  assert.equal(
    values.reduce((a, b) => a + b, 0),
    10000,
  );
  // Divisione esatta: nessun cambiamento.
  assert.deepEqual(
    monthly(sub(19000, 2), ["2026-11", "2026-12"]),
    [9500, 9500],
  );
  // Due centesimi avanzano su 4 mesi: i primi due mesi li ricevono.
  assert.deepEqual(
    monthly(sub(10002, 4), ["2026-11", "2026-12", "2027-01", "2027-02"]),
    [2501, 2501, 2500, 2500],
  );
});

test("i piani consegnati prima del CRM contano nel pacchetto", async () => {
  const { plansDelivered } =
    await import("../src/modules/crm/online-coaching.ts");
  const { cycleEnd } = await import("../src/modules/crm/plan-cycles.ts");
  const cycle = (id, startsOn) => ({
    id,
    studentId: "anna",
    planId: "p",
    month: startsOn.slice(0, 7),
    startsOn,
    endsOn: cycleEnd(startsOn),
    createdAt: `${startsOn}T10:00:00.000Z`,
  });
  // Pacchetto da 3 con 2 programmi già consegnati: il piano importato è il terzo.
  const subscription = {
    ...sub(30000, 3, "2026-10-12"),
    endsOn: "2027-01-03",
    plansBefore: 2,
  };
  const third = cycle("terzo", "2026-12-07");
  const state = { ...stateWith(subscription), assignments: [third] };
  assert.equal(plansDelivered([third], subscription), 3);
  assert.equal(planValue(state, third), 10000);
  // Un quarto ciclo va oltre i piani inclusi: nessun valore.
  const fourth = cycle("quarto", "2027-01-04");
  const over = { ...state, assignments: [third, fourth] };
  assert.equal(planValue(over, fourth), 0);
  // Senza il campo il conteggio resta quello dei piani assegnati.
  assert.equal(plansDelivered([third], sub(30000, 3)), 1);
});
