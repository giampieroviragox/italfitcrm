import assert from "node:assert/strict";
import test from "node:test";
import { countFinishedLessons } from "../src/modules/crm/lesson-accrual.ts";
import {
  defaultPriceList,
  lessonPrice,
  priceChanges,
  priceListOf,
  withPriceList,
} from "../src/modules/crm/price-list.ts";
import {
  projectState,
  restrictUpdate,
  staffScope,
} from "../src/modules/crm/permissions.ts";
import { isCrmState } from "../src/modules/crm/schema.ts";
import { studentProjection } from "../src/modules/crm/student-portal-model.ts";

const tier = (id, lessons) => ({
  id,
  name: id,
  description: "",
  archived: false,
  entitlements: { plans: !lessons, lessons, monthlyBookingLimit: null },
});
const admin = (id, extra) => ({
  id,
  name: id,
  email: `${id}@example.com`,
  role: "admin",
  status: "active",
  ...extra,
});
const state = () => ({
  version: 1,
  students: [
    {
      id: "a",
      firstName: "A",
      lastName: "Test",
      email: "a@example.com",
      status: "active",
      tierId: "studio",
      joinedAt: "2026-10-01",
      coach: "",
      properties: {},
    },
  ],
  tiers: [tier("online", false), tier("studio", true)],
  properties: [],
  admins: [
    admin("owner", { role: "owner" }),
    admin("giorgio", { teamRole: "admin" }),
    admin("marta", { teamRole: "coach" }),
  ],
  lessons: [
    {
      id: "l1",
      title: "l1",
      startsAt: "2026-12-18T10:00:00.000Z",
      durationMinutes: 90,
      capacity: 1,
      coach: "Coach",
      location: "Milano",
      cancelled: false,
    },
  ],
  bookings: [
    {
      id: "b1",
      lessonId: "l1",
      studentId: "a",
      cancelled: false,
      createdAt: "2026-12-10T10:00:00.000Z",
    },
  ],
});
const edited = (change) => {
  const list = structuredClone(defaultPriceList);
  change(list);
  return list;
};

test("senza un listino salvato valgono i prezzi iniziali; salvato, sta su un solo tier", () => {
  const start = state();
  assert.equal(priceListOf(start), defaultPriceList);
  const once = withPriceList(
    start,
    edited((l) => (l.packs[0].price = 40_000)),
  );
  assert.equal(once.tiers.find((t) => t.priceList).id, "studio");
  const twice = withPriceList(
    once,
    edited((l) => (l.packs[0].price = 41_000)),
  );
  assert.equal(twice.tiers.filter((t) => t.priceList).length, 1);
  assert.equal(priceListOf(twice).packs[0].price, 41_000);
  assert.ok(isCrmState(twice));
  assert.throws(
    () =>
      withPriceList(
        start,
        edited((l) => (l.packs[0].name = " ")),
      ),
    /Controlla nomi/,
  );
});

test("una durata con le sue tariffe vince su «Ogni durata», anche dove è vuota", () => {
  const list = edited((l) =>
    l.lessons.monza.push({ minutes: 90, prices: [6000, null] }),
  );
  assert.equal(lessonPrice(list, "monza", 1, 90), 6000);
  assert.equal(lessonPrice(list, "monza", 2, 90), undefined);
  assert.equal(lessonPrice(list, "monza", 2, 60), 2500);
  assert.equal(lessonPrice(list, "milano", 1, 90), undefined);
});

test("un prezzo nuovo vale solo da quel momento in poi", () => {
  const now = new Date("2026-12-18T22:00:00Z");
  assert.deepEqual(countFinishedLessons(state(), now).skipped, ["l1"]);
  const list = (price) =>
    edited((l) => l.lessons.milano.push({ minutes: 90, prices: [price] }));
  const before = new Date("2026-12-01T10:00:00Z");
  const priced = withPriceList(state(), list(10_000), before);
  const price = (s) => studentProjection(s, "a").lessons[0].charge.price;
  assert.equal(price(priced), 10_000);
  const counted = countFinishedLessons(priced, now).state;
  assert.equal(counted.students[0].lessonWallet.lessons[0].price, 10_000);
  // Cambiato dopo la lezione, ma prima del conteggio: resta il prezzo di allora.
  const later = withPriceList(
    priced,
    list(12_000),
    new Date("2026-12-18T20:00:00Z"),
  );
  assert.equal(
    countFinishedLessons(later, now).state.students[0].lessonWallet.lessons[0]
      .price,
    10_000,
  );
  assert.equal(
    lessonPrice(priceListOf(later, "2026-12-20T10:00:00Z"), "milano", 1, 90),
    12_000,
  );
  assert.equal(
    lessonPrice(priceListOf(later, "2026-11-20T10:00:00Z"), "milano", 1, 90),
    undefined,
  );
  assert.ok(isCrmState(later));
});

test("prima di confermare si leggono tutte le differenze", () => {
  const next = edited((l) => {
    l.lessons.milano[0].prices[1] = 5500;
    l.packs[0].price = 80_000;
    l.packs.push({ ...l.packs[0], id: "x", name: "Monza 5 ore" });
  });
  assert.deepEqual(priceChanges(defaultPriceList, next), [
    "Milano, 60 min, 2 persone: 50 € → 55 €",
    "Pacchetto «Milano 1:1 · 10 ore + 1 in regalo»: 750 € → 800 €",
    "Nuovo pacchetto «Monza 5 ore»: 800 €",
  ]);
  assert.deepEqual(priceChanges(next, next), []);
});

test("il listino lo cambiano gli admin, non i coach", () => {
  const current = state();
  const change = (id) => {
    const scope = staffScope(current, id);
    return restrictUpdate(
      current,
      withPriceList(
        projectState(current, scope),
        edited((l) => (l.packs[0].price = 1)),
      ),
      scope,
    );
  };
  assert.equal(priceListOf(change("giorgio")).packs[0].price, 1);
  assert.throws(() => change("marta"), /permessi/);
});
