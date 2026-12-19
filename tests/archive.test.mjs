import assert from "node:assert/strict";
import test from "node:test";
import { restoreRecord } from "../src/modules/crm/archive-restore.ts";
import { archivedOf } from "../src/modules/crm/archived-records.ts";
import { onlineMonth } from "../src/modules/crm/accounting.ts";
import { applyRaceCommand } from "../src/modules/crm/cycle-feedback.ts";
import {
  applyWalletCommand,
  remainingCredit,
} from "../src/modules/crm/lesson-wallet.ts";
import {
  applyCoachingCommand,
  coachingOutstanding,
  currentSubscription,
} from "../src/modules/crm/online-coaching.ts";
import { projectState, staffScope } from "../src/modules/crm/permissions.ts";
import { applyProgressCommand } from "../src/modules/crm/progress-records.ts";
import { isCrmState } from "../src/modules/crm/schema.ts";
import { validateStaffUpdate } from "../src/modules/crm/server/validation.ts";
import { studentProjection } from "../src/modules/crm/student-portal-model.ts";
import { prepareTransition } from "../src/modules/crm/transition.ts";
import { applyMaxCommand } from "../src/modules/crm/workout-log.ts";
import { defaultPriceList, packCredit } from "../src/modules/crm/price-list.ts";

const milanoPrivateCredit = packCredit(defaultPriceList.packs[0]);

const now = new Date("2026-11-17T10:00:00Z");
const today = "2026-11-17";
const state = () => ({
  version: 1,
  students: [
    {
      id: "a",
      firstName: "Anna",
      lastName: "Test",
      email: "a@example.com",
      status: "active",
      tierId: "online",
      joinedAt: "2026-10-01",
      coach: "",
      tags: [],
      properties: {},
    },
  ],
  tiers: [{ id: "online", name: "Online", description: "", archived: false }],
  properties: [],
  admins: [
    {
      id: "owner",
      name: "Owner",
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
      teamRole: "coach",
    },
  ],
});
const create = (s, startsOn = "2026-11-02", endsOn = "2027-01-24") =>
  applyCoachingCommand(
    s,
    {
      action: "create",
      studentId: "a",
      subscription: {
        durationMonths: 3,
        startsOn,
        endsOn,
        coachId: "marta",
        price: 39_000,
      },
    },
    now,
  );
const student = (s) => s.students[0];
const archive = (s, subscriptionId) =>
  applyCoachingCommand(
    s,
    { action: "archive", studentId: "a", subscriptionId },
    now,
    "Giorgio",
  );

test("un abbonamento con incassi si archivia e si ripristina identico", () => {
  const created = create(state());
  const id = student(created).onlineSubscriptions[0].id;
  const paid = applyCoachingCommand(
    created,
    {
      action: "payment",
      studentId: "a",
      subscriptionId: id,
      amount: 10_000,
      paidOn: "2026-11-03",
    },
    now,
  );
  const away = prepareTransition(paid, archive(paid, id));
  assert.ok(isCrmState(away));
  assert.deepEqual(student(away).onlineSubscriptions, []);
  assert.equal(
    currentSubscription(student(away).onlineSubscriptions, today),
    undefined,
  );
  // Non c'è più niente da incassare, ma i soldi ricevuti restano.
  assert.equal(coachingOutstanding(student(away)), 0);
  const month = onlineMonth(away, "2026-11");
  assert.deepEqual(
    [month.activeSubscriptions, month.sold, month.open, month.collected],
    [0, 0, 0, 10_000],
  );
  assert.match(month.payments[0].item, /archiviato/);
  const [entry] = archivedOf(student(away), "subscription");
  assert.equal(entry.by, "Giorgio");

  const back = prepareTransition(away, restoreRecord(away, "a", id));
  assert.deepEqual(
    student(back).onlineSubscriptions,
    student(paid).onlineSubscriptions,
  );
  assert.deepEqual(student(back).archivedRecords, []);
  assert.equal(
    student(back).history.at(-1).text,
    "Abbonamento Coaching online ripristinato",
  );
});

test("un abbonamento non torna sopra un altro dello stesso periodo", () => {
  const created = create(state());
  const id = student(created).onlineSubscriptions[0].id;
  const replaced = create(archive(created, id));
  assert.throws(() => restoreRecord(replaced, "a", id), /c’è già un abbonam/);
  const other = student(replaced).onlineSubscriptions[0].id;
  const back = restoreRecord(archive(replaced, other), "a", id);
  assert.equal(student(back).onlineSubscriptions[0].id, id);
});

test("una lezione archiviata rende l’ora al pacchetto e, ripristinata, la riprende", () => {
  let s = applyWalletCommand(
    state(),
    { action: "credit", studentId: "a", credit: milanoPrivateCredit },
    now,
  );
  const credit = student(s).lessonWallet.credits[0];
  s = applyWalletCommand(
    s,
    {
      action: "record",
      studentId: "a",
      creditId: credit.id,
      lesson: {
        title: "1:1",
        startsAt: "2026-11-16T17:00:00.000Z",
        minutes: 60,
        venue: "milano",
        participants: 1,
      },
    },
    now,
  );
  const lessonId = student(s).lessonWallet.lessons[0].id;
  const away = applyWalletCommand(
    s,
    { action: "lesson", studentId: "a", lessonId, change: { to: "removed" } },
    now,
    "Giorgio",
  );
  assert.ok(isCrmState(away));
  const left = (x) => remainingCredit(student(x).lessonWallet, credit);
  assert.deepEqual([left(s), left(away)], [600, 660]);
  const back = restoreRecord(away, "a", lessonId);
  assert.equal(left(back), 600);
  assert.equal(student(back).lessonWallet.lessons[0].creditId, credit.id);
  // Se nel frattempo il pacchetto è finito, lo dice invece di andare sotto.
  const empty = applyWalletCommand(
    away,
    {
      action: "adjust",
      studentId: "a",
      creditId: credit.id,
      amount: -660,
      reason: "Prova",
    },
    now,
  );
  assert.throws(() => restoreRecord(empty, "a", lessonId), /non ha più ore/);
});

test("massimali, misure, test e gare archiviati anche dallo studente si ripristinano", () => {
  let s = applyMaxCommand(
    state(),
    "a",
    {
      action: "add",
      record: { exercise: "Back Squat", reps: 1, kg: 100, date: today },
    },
    today,
    now,
  );
  s = applyProgressCommand(
    s,
    "a",
    { action: "addMeasurement", record: { date: today, weightKg: 70 } },
    today,
    now,
  );
  s = applyProgressCommand(
    s,
    "a",
    { action: "addTest", record: { test: "cooper", date: today, value: 2500 } },
    today,
    now,
  );
  s = applyRaceCommand(
    s,
    "a",
    {
      action: "add",
      race: { name: "Hyrox", date: "2026-12-20", location: "Milano" },
    },
    today,
    now,
  );
  const before = student(s);
  const ids = [
    before.maxes[0].id,
    before.measurements[0].id,
    before.testResults[0].id,
    before.races[0].id,
  ];
  let away = applyMaxCommand(
    s,
    "a",
    { action: "remove", id: ids[0] },
    today,
    now,
  );
  away = applyProgressCommand(
    away,
    "a",
    { action: "removeMeasurement", id: ids[1] },
    today,
    now,
  );
  away = applyProgressCommand(
    away,
    "a",
    { action: "removeTest", id: ids[2] },
    today,
    now,
  );
  away = applyRaceCommand(
    away,
    "a",
    { action: "remove", id: ids[3] },
    today,
    now,
  );
  assert.ok(isCrmState(away));
  assert.equal(student(away).archivedRecords.length, 4);
  // Lo studente non riceve l'archivio.
  assert.equal("archivedRecords" in studentProjection(away, "a"), false);
  const back = ids.reduce((x, id) => restoreRecord(x, "a", id), away);
  for (const key of ["maxes", "measurements", "testResults", "races"])
    assert.deepEqual(student(back)[key], before[key], key);
  assert.throws(
    () => restoreRecord(back, "a", ids[0]),
    /non è più in archivio/,
  );
});

test("l’archivio rispetta i permessi e non si altera salvando la scheda", () => {
  const created = create(state());
  const id = student(created).onlineSubscriptions[0].id;
  const s = archive(created, id);
  student(s).coach = "Marta";
  // Marta vede i suoi clienti, non gli abbonamenti archiviati con i prezzi.
  const view = projectState(s, staffScope(s, "marta"));
  assert.deepEqual(student(view).archivedRecords, []);
  const tampered = structuredClone(s);
  student(tampered).archivedRecords = [];
  const saved = validateStaffUpdate(s, tampered, {
    role: "owner",
    record_id: "owner",
  });
  assert.equal(student(saved).archivedRecords.length, 1);
});
