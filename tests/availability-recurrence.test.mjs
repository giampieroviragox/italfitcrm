import test from "node:test";
import assert from "node:assert/strict";
import {
  addPeriods,
  changeSeries,
  describeSeries,
  followingInSeries,
  repeatWeekly,
  weeklyDates,
} from "../src/modules/crm/availability-recurrence.ts";
import {
  periodFromFields,
  selectionForPeriod,
} from "../src/modules/crm/availability-time.ts";
import { isAvailability } from "../src/modules/crm/availability.ts";

const monday = (date, capacity = 8) =>
  periodFromFields(date, "18:00", "19:30", capacity, "milano");

test("la ripetizione settimanale mantiene l’ora di Roma anche col cambio dell’ora legale", () => {
  const series = repeatWeekly(monday("2027-03-15"), "2027-04-05");
  assert.deepEqual(
    series.map((slot) => selectionForPeriod(slot).date),
    ["2027-03-15", "2027-03-22", "2027-03-29", "2027-04-05"],
  );
  assert.ok(
    series.every(
      (slot) =>
        selectionForPeriod(slot).start === "18:00" &&
        selectionForPeriod(slot).end === "19:30" &&
        slot.venue === "milano" &&
        slot.slotCount === 8,
    ),
  );
  // 18:00 is 17:00 UTC in winter and 16:00 UTC after 28 March 2027.
  assert.equal(series[1].start, "2027-03-22T17:00:00.000Z");
  assert.equal(series[2].start, "2027-03-29T16:00:00.000Z");
  assert.ok(isAvailability(series));
});

test("la ripetizione rifiuta una fine precedente o oltre un anno", () => {
  assert.deepEqual(weeklyDates("2027-01-04", "2027-01-04"), ["2027-01-04"]);
  assert.throws(() => weeklyDates("2027-01-04", "2027-01-03"), /prima/);
  assert.equal(weeklyDates("2027-01-04", "2028-01-03").length, 53);
  assert.throws(() => weeklyDates("2027-01-04", "2028-01-10"), /un anno/);
});

test("le settimane già occupate vengono saltate e segnalate", () => {
  const taken = periodFromFields("2027-01-18", "19:00", "20:00", 4, "milano");
  const { slots, skipped } = addPeriods(
    [taken],
    repeatWeekly(monday("2027-01-11"), "2027-02-01"),
  );
  assert.deepEqual(
    skipped.map((slot) => selectionForPeriod(slot).date),
    ["2027-01-18"],
  );
  assert.equal(slots.length, 4);
  assert.ok(slots.includes(taken));
  assert.throws(
    () => addPeriods(slots, [monday("2027-01-11")]),
    /si sovrappone/,
  );
});

test("una fascia della serie si modifica o si toglie da sola", () => {
  const series = repeatWeekly(monday("2027-01-11"), "2027-02-01");
  const removed = changeSeries(series, series[1], undefined, "one");
  assert.deepEqual(
    removed.map((slot) => selectionForPeriod(slot).date),
    ["2027-01-11", "2027-01-25", "2027-02-01"],
  );
  const bigger = monday("2027-01-18", 10);
  const changed = changeSeries(series, series[1], bigger, "one");
  assert.equal(changed.length, 4);
  // A changed period leaves the series: the others are still one series.
  assert.equal(followingInSeries(changed, changed[0]).length, 3);
});

test("questa e le successive: rimozione e spostamento della serie", () => {
  const other = periodFromFields("2027-01-12", "07:00", "08:00", 2, "monza");
  const series = repeatWeekly(monday("2027-01-11"), "2027-02-01");
  const slots = [...series, other].sort((a, b) =>
    a.start.localeCompare(b.start),
  );
  assert.equal(followingInSeries(slots, series[1]).length, 3);

  const cut = changeSeries(slots, series[2], undefined, "following");
  assert.deepEqual(
    cut.map((slot) => selectionForPeriod(slot).date),
    ["2027-01-11", "2027-01-12", "2027-01-18"],
  );

  // From the 18th the series moves to Tuesdays 19:00–20:00 in Monza, 6 places.
  const target = periodFromFields("2027-01-19", "19:00", "20:00", 6, "monza");
  const moved = changeSeries(slots, series[1], target, "following");
  assert.ok(isAvailability(moved));
  assert.deepEqual(
    moved.map((slot) => {
      const { date, start } = selectionForPeriod(slot);
      return `${date} ${start} ${slot.venue} ${slot.slotCount}`;
    }),
    [
      "2027-01-11 18:00 milano 8",
      "2027-01-12 07:00 monza 2",
      "2027-01-19 19:00 monza 6",
      "2027-01-26 19:00 monza 6",
      "2027-02-02 19:00 monza 6",
    ],
  );

  const blocker = periodFromFields("2027-01-26", "19:30", "21:00", 1, "milano");
  assert.throws(
    () =>
      changeSeries(
        [...slots, blocker].sort((a, b) => a.start.localeCompare(b.start)),
        series[1],
        target,
        "following",
      ),
    /26 gen/,
  );
  assert.throws(
    () => changeSeries(slots, monday("2027-03-01"), undefined, "following"),
    /cambiata/,
  );
});

test("la conferma riassume le serie e lascia le fasce singole", () => {
  const series = repeatWeekly(monday("2027-01-11"), "2027-02-01");
  const single = periodFromFields("2027-01-12", "07:00", "08:00", 1, "monza");
  const lines = describeSeries(
    [...series, single],
    (slot) => selectionForPeriod(slot).date,
  );
  assert.deepEqual(lines, [
    "4 fasce di lunedì, 18:00–19:30 · Milano, dall’11 gen al 1 feb · 8 posti",
    "2027-01-12",
  ]);
});
