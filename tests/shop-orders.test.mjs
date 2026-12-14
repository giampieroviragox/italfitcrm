import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import test from "node:test";
import {
  applyShopOrder,
  coachingMonths,
  isPaidOrder,
  nextMonday,
  parseShopOrder,
} from "../src/modules/crm/shop-orders.ts";
import { validShopSignature } from "../src/modules/crm/shop-signature.ts";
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
  assert.deepEqual(result.unknown, ["Borraccia"]);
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
