import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import test from "node:test";
import {
  applyShopOrder,
  coachingMonths,
  guidedProgram,
  hasPrograms,
  isPaidOrder,
  nextMonday,
  parseShopOrder,
} from "../src/modules/crm/shop-orders.ts";
import { validShopSignature } from "../src/modules/crm/shop-signature.ts";
import {
  accountingMonths,
  onlineMonth,
} from "../src/modules/crm/accounting.ts";
import { projectState, staffScope } from "../src/modules/crm/permissions.ts";
import { studentAccess } from "../src/modules/crm/tier-access.ts";
import { prepareTransition } from "../src/modules/crm/transition.ts";

const wooOrder = (extra = {}) => ({
  id: 6359,
  status: "processing",
  date_paid_gmt: "2026-12-10T08:15:00",
  billing: {
    first_name: "Mario",
    last_name: "Prova",
    email: "Mario.Prova@Example.com",
    phone: "+39 333 0000000",
    address_1: "Via Esempio 1",
  },
  line_items: [
    {
      product_id: 41,
      name: "Percorso personalizzato - 3 mesi",
      sku: "",
      total: "243.44",
      total_tax: "53.56",
    },
  ],
  ...extra,
});
const baseState = (students = []) => ({
  version: 1,
  tiers: [
    {
      id: "online",
      name: "Coaching online",
      description: "",
      archived: false,
      entitlements: { plans: true, lessons: false, monthlyBookingLimit: null },
    },
    {
      id: "tier-guidato",
      name: "Nome qualsiasi",
      description: "",
      archived: false,
      entitlements: {
        plans: false,
        lessons: false,
        monthlyBookingLimit: null,
        guided: true,
      },
    },
  ],
  properties: [],
  admins: [
    {
      id: "owner",
      name: "Proprietario",
      email: "owner@example.com",
      role: "owner",
      status: "active",
    },
    {
      id: "coach",
      name: "Team Italfit Online",
      email: "coach@example.com",
      role: "admin",
      status: "active",
    },
  ],
  students,
  plans: [],
  assignments: [],
  lessons: [],
  bookings: [],
});
const options = {
  coachId: "coach",
  coachName: "Giorgio Galbiati",
  now: new Date("2026-12-10T09:00:00Z"),
};

test("legge un ordine WooCommerce: email, giorno di pagamento a Roma, totale con IVA", () => {
  const order = parseShopOrder(wooOrder());
  assert.equal(order.id, "6359");
  assert.equal(order.email, "mario.prova@example.com");
  assert.equal(order.paidOn, "2026-12-10");
  assert.equal(order.items[0].total, 29700);
  assert.equal(isPaidOrder(order), true);
  assert.equal(
    isPaidOrder(
      parseShopOrder(wooOrder({ status: "pending", date_paid_gmt: null })),
    ),
    false,
  );
  assert.equal(
    parseShopOrder({ id: 1, billing: { email: "non-valida" } }),
    null,
  );
  // Nessun dato di fatturazione oltre a quelli che servono.
  assert.equal("address_1" in order, false);
});

test("riconosce i pacchetti di coaching dal nome del prodotto", () => {
  assert.equal(
    coachingMonths({ name: "Percorso personalizzato – 6 mesi", sku: "" }),
    6,
  );
  assert.equal(
    coachingMonths({ name: "Coaching online annuale", sku: "" }),
    12,
  );
  assert.equal(
    coachingMonths({ name: "Percorso personalizzato trimestrale", sku: "" }),
    3,
  );
  assert.equal(
    coachingMonths({ name: "Programma guidato Hyrox", sku: "" }),
    null,
  );
  assert.equal(coachingMonths({ name: "Maglietta", sku: "" }), null);
  assert.equal(nextMonday("2026-12-10"), "2026-12-14");
  assert.equal(nextMonday("2026-12-14"), "2026-12-14");
});

test("riconosce i prodotti del sito dall'ID, anche se rinominati", () => {
  const months = (productId) =>
    coachingMonths({ productId, name: "Nome nuovo", sku: "" });
  assert.deepEqual(["3443", "3445", "3447"].map(months), [3, 6, 12]);
  assert.equal(months("3441"), null);
  const guided = (productId, name = "Nome nuovo") =>
    guidedProgram({ productId, name, sku: "" });
  assert.deepEqual(
    ["3441", "3439", "3438", "3436", "3443"].map((id) => guided(id)),
    ["hyrox", "hybrid", "old-school", "home-edition", null],
  );
  assert.equal(guided("9999", "Programma Guidato Ibrido 2027"), "hybrid");
  const order = (...line_items) => parseShopOrder(wooOrder({ line_items }));
  for (const product_id of [3443, 3445, 3447, 3441, 3439, 3438, 3436])
    assert.equal(hasPrograms(order({ product_id, name: "Nome nuovo" })), true);
});

test("un ordine di solo merchandising non tocca il CRM", () => {
  const order = parseShopOrder(
    wooOrder({
      line_items: [
        { product_id: 6189, name: "EARLY MORNINGS HOODIE", total: "46" },
        { product_id: 4854, name: "CAP TEAM ITALFIT", total: "19" },
      ],
    }),
  );
  assert.equal(isPaidOrder(order), true);
  assert.equal(hasPrograms(order), false);
  assert.throws(() => applyShopOrder(baseState(), order, options));
});

const guidedOrder = (extra = {}) =>
  parseShopOrder(
    wooOrder({
      id: 8000,
      line_items: [
        {
          product_id: 3441,
          name: "Programma Guidato Hyrox",
          total: "32.70",
          total_tax: "7.20",
        },
        { product_id: 4854, name: "CAP TEAM ITALFIT", total: "19" },
      ],
      ...extra,
    }),
  );

test("un programma guidato dà tier, iscrizione e pagamento, una volta sola", () => {
  const first = applyShopOrder(baseState(), guidedOrder(), options);
  const student = first.state.students[0];
  assert.equal(first.created, true);
  assert.deepEqual(first.unknown, []);
  // Solo il tier guidato, trovato dal servizio e non dal nome.
  assert.deepEqual(student.tierIds, ["tier-guidato"]);
  const access = studentAccess(first.state, student);
  assert.deepEqual([access.guided, access.coaching], [true, false]);
  assert.equal(student.onlineSubscriptions, undefined);
  assert.deepEqual(student.guidedPrograms, [
    { category: "hyrox", startsOn: "2026-12-10", level: "base" },
  ]);
  assert.deepEqual(student.shopPurchases, [
    {
      orderId: "8000",
      paidOn: "2026-12-10",
      items: [
        { name: "Programma Guidato Hyrox", amount: 3990, guided: "hyrox" },
      ],
    },
  ]);
  assert.doesNotThrow(() => prepareTransition(baseState(), first.state));
  // In contabilità conta come incasso, non come piano con un valore.
  const month = onlineMonth(first.state, "2026-12");
  assert.equal(month.collected, 3990);
  assert.equal(month.payments[0].item, "Programma guidato Hyrox");
  assert.equal(month.planValue, 0);
  assert.equal(month.open, 0);
  assert.ok(accountingMonths(first.state, "2027-01-10").includes("2026-12"));
  // Lo stesso ordine aggiornato sul sito non cambia niente.
  const again = applyShopOrder(first.state, guidedOrder(), options);
  assert.equal(again.already, true);
  assert.equal(again.state, first.state);
});

test("un secondo acquisto dello stesso programma aggiunge solo il pagamento", () => {
  const first = applyShopOrder(baseState(), guidedOrder(), options).state;
  first.students[0].guidedPrograms[0].level = "advanced";
  const { state } = applyShopOrder(
    first,
    guidedOrder({ id: 8001, date_paid_gmt: "2027-01-08T09:00:00" }),
    options,
  );
  assert.deepEqual(state.students[0].guidedPrograms, [
    { category: "hyrox", startsOn: "2026-12-10", level: "advanced" },
  ]);
  assert.equal(state.students[0].shopPurchases.length, 2);
  assert.equal(onlineMonth(state, "2027-01").collected, 3990);
});

test("percorso e programma guidato nello stesso ordine danno entrambi i tier", () => {
  const order = parseShopOrder(
    wooOrder({
      line_items: [
        { product_id: 3443, name: "Percorso 3 mesi", total: "390" },
        { product_id: 3436, name: "Home Edition", total: "39.90" },
      ],
    }),
  );
  const { state } = applyShopOrder(baseState(), order, options);
  assert.deepEqual(state.students[0].tierIds, ["online", "tier-guidato"]);
  // Ogni importo è contato una volta.
  assert.equal(onlineMonth(state, "2026-12").collected, 42990);
});

test("un programma nuovo non riconosciuto avvisa lo staff una volta sola", () => {
  const order = parseShopOrder(
    wooOrder({
      line_items: [
        {
          product_id: 9999,
          name: "Programma Guidato Maratona",
          total: "39.90",
        },
      ],
    }),
  );
  const first = applyShopOrder(baseState(), order, options);
  assert.deepEqual(first.unknown, ["Programma Guidato Maratona"]);
  assert.deepEqual(first.state.students[0].tierIds, ["tier-guidato"]);
  assert.equal(applyShopOrder(first.state, order, options).already, true);
});

test("chi non vede gli incassi non vede gli acquisti dal sito", () => {
  const { state } = applyShopOrder(baseState(), guidedOrder(), options);
  state.admins.push({
    id: "marta",
    name: "Giorgio Galbiati",
    email: "marta@example.com",
    role: "admin",
    status: "active",
    teamRole: "coach",
  });
  const seen = projectState(state, staffScope(state, "marta")).students;
  assert.equal(seen.length, 1);
  assert.equal(seen[0].shopPurchases, undefined);
});

test("un ordine pagato crea la scheda con abbonamento e incasso, una volta sola", () => {
  const order = parseShopOrder(wooOrder());
  const first = applyShopOrder(baseState(), order, options);
  assert.equal(first.created, true);
  const student = first.state.students[0];
  assert.equal(student.email, "mario.prova@example.com");
  assert.deepEqual(student.tierIds, ["online"]);
  assert.equal(student.coach, "Giorgio Galbiati");
  const [sub] = student.onlineSubscriptions;
  assert.equal(sub.durationMonths, 3);
  assert.equal(sub.startsOn, "2026-12-14");
  assert.equal(sub.endsOn, "2027-03-07");
  assert.equal(sub.price, 29700);
  assert.equal(sub.orderId, "6359");
  assert.deepEqual(
    sub.payments.map((p) => [p.amount, p.date]),
    [[29700, "2026-12-10T11:00:00.000Z"]],
  );
  // Lo stato risultante supera la validazione completa del CRM.
  assert.doesNotThrow(() => prepareTransition(baseState(), first.state));
  // Lo stesso ordine ricevuto di nuovo non aggiunge niente.
  const again = applyShopOrder(first.state, order, options);
  assert.equal(again.created, false);
  assert.equal(again.subscriptions.length, 0);
  assert.equal(again.state.students[0].onlineSubscriptions.length, 1);
});

test("un rinnovo di un cliente esistente parte dopo il pacchetto in corso", () => {
  const existing = {
    id: "s1",
    firstName: "Mario",
    lastName: "Prova",
    email: "mario.prova@example.com",
    status: "active",
    tierId: "studio",
    tierIds: ["studio"],
    joinedAt: "2026-01-01",
    coach: "Giorgio Galbiati",
    properties: {},
    onlineSubscriptions: [
      {
        id: "old",
        createdAt: "2026-09-01T10:00:00.000Z",
        durationMonths: 3,
        startsOn: "2026-09-21",
        endsOn: "2026-12-20",
        coachId: "coach",
        price: 29700,
      },
    ],
  };
  const order = parseShopOrder(
    wooOrder({
      id: 7000,
      line_items: [
        {
          product_id: 42,
          name: "Percorso personalizzato - 6 mesi",
          total: "690.00",
          total_tax: "0",
        },
        { product_id: 9, name: "Borraccia", total: "15" },
      ],
    }),
  );
  const result = applyShopOrder(baseState([existing]), order, options);
  assert.equal(result.created, false);
  const student = result.state.students[0];
  assert.deepEqual(student.tierIds, ["studio", "online"]);
  const renewal = student.onlineSubscriptions.at(-1);
  assert.equal(renewal.startsOn, "2026-12-21");
  assert.equal(renewal.durationMonths, 6);
  // Il merchandising nello stesso ordine viene ignorato.
  assert.deepEqual(result.unknown, []);
});

test("la firma del webhook è verificata sul corpo esatto", () => {
  const body = JSON.stringify(wooOrder());
  const signature = createHmac("sha256", "segreto")
    .update(body)
    .digest("base64");
  assert.equal(validShopSignature(body, signature, "segreto"), true);
  assert.equal(validShopSignature(body + " ", signature, "segreto"), false);
  assert.equal(validShopSignature(body, signature, "altro"), false);
  assert.equal(validShopSignature(body, null, "segreto"), false);
  assert.equal(validShopSignature(body, signature, ""), false);
});
