import assert from "node:assert/strict";
import test from "node:test";
import { studentChanges } from "../src/modules/crm/activity.ts";
import {
  defaultPriceList,
  withPriceList,
} from "../src/modules/crm/price-list.ts";
import { openingEmail } from "../src/modules/crm/lesson-email.ts";
import {
  applyOpeningsCommand,
  bookingOpensAt,
  lessonOpeningsOf,
  newOpenings,
  openNextWeek,
  openingDelay,
  weekSlots,
} from "../src/modules/crm/lesson-openings.ts";
import {
  leaveWaitlist,
  promoteWaiting,
  waitingFor,
} from "../src/modules/crm/lesson-waitlist.ts";
import { upcomingReminders } from "../src/modules/crm/reminders.ts";
import { isCrmState } from "../src/modules/crm/schema.ts";
import { prepareStudentBooking } from "../src/modules/crm/student-booking.ts";
import { studentProjection } from "../src/modules/crm/student-portal-model.ts";

const student = (id, venue, extra = {}) => ({
  id,
  firstName: id.toUpperCase(),
  lastName: "Test",
  email: `${id}@example.com`,
  status: "active",
  tierId: "studio",
  joinedAt: "2082-10-01",
  coach: "",
  properties: { "sede-principale": venue },
  access: { status: "active", invitedAt: "2082-10-01T10:00:00.000Z" },
  ...extra,
});
const slot = (start, venue = "milano", places = 2) => ({
  start,
  end: new Date(Date.parse(start) + 3_600_000).toISOString(),
  slotCount: places,
  venue,
});
// Anno lontano con lo stesso calendario del 2026: il test non scade.
// Settimana 28 dicembre – 3 gennaio; il martedì alle 18 a Milano.
const tuesday = "2082-12-29T17:00:00.000Z";
const state = () => ({
  version: 1,
  students: [
    student("a", "Milano", { bookingPriority: 1 }),
    student("b", "Milano", { bookingPriority: 3 }),
    student("c", "Milano"),
    student("d", "Monza"),
    student("e", "Milano", { access: null }),
  ],
  tiers: [
    {
      id: "studio",
      name: "Sede",
      description: "",
      archived: false,
      entitlements: { plans: false, lessons: true, monthlyBookingLimit: null },
    },
  ],
  properties: [
    {
      id: "sede-principale",
      name: "Sede principale",
      type: "select",
      description: "",
      group: "Dati",
      required: false,
      options: ["Milano", "Monza"],
      archived: false,
    },
  ],
  admins: [
    {
      id: "owner",
      name: "Giorgio Galbiati",
      email: "owner@example.com",
      role: "owner",
      status: "active",
      availability: [slot(tuesday)],
    },
  ],
  lessons: [],
  bookings: [],
});
const id = `availability:owner:${Date.parse(tuesday)}:60`;
const on = (s, now = new Date("2082-12-22T10:00:00Z")) =>
  applyOpeningsCommand(
    s,
    { action: "settings", enabled: true, time: "18:00" },
    now,
  );
// Domenica 27 dicembre, ore 18 a Roma.
const sunday = (clock) => new Date(`2082-12-27T${clock}:00+01:00`);
const opened = () => openNextWeek(on(state()), sunday("17:20"));
const book = (s, who, when, options = {}) =>
  prepareStudentBooking(
    s,
    who,
    id,
    options.cancelled ?? false,
    +when,
    undefined,
    options.waitlist,
  );

test("finché l'apertura settimanale è spenta non cambia niente", () => {
  const s = state();
  assert.equal(bookingOpensAt(s, { ...lessonOf(s) }, s.students[0]), undefined);
  assert.equal(
    book(s, "c", new Date("2082-12-20T10:00:00Z")).bookings.length,
    1,
  );
  assert.equal(openNextWeek(s, sunday("17:20")), s);
});
const lessonOf = (s) =>
  studentProjection(s, "a").lessons.find((l) => l.id === id);

test("la domenica si apre da sola, solo per la sede con fasce e una volta", () => {
  const s = on(state());
  assert.ok(isCrmState(s));
  assert.throws(() => book(s, "a", sunday("12:00")), /non sono ancora aperte/);
  // Troppo presto, tardi o in un altro giorno: niente.
  for (const when of ["15:30", "18:30"])
    assert.equal(openNextWeek(s, sunday(when)), s);
  assert.equal(openNextWeek(s, new Date("2082-12-26T16:20:00Z")), s);
  const next = openNextWeek(s, sunday("17:20"));
  assert.deepEqual(newOpenings(s, next), [
    {
      week: "2082-12-28",
      venue: "milano",
      opensAt: "2082-12-27T17:00:00.000Z",
      // Chi non ha l'account e chi è di Monza non riceve l'email.
      recipients: 3,
    },
  ]);
  assert.equal(openNextWeek(next, sunday("17:40")), next);
});

test("priorità ogni 15 minuti, tutti dopo un'ora", () => {
  assert.deepEqual(
    [1, 2, 3, 4, undefined].map(openingDelay),
    [0, 15, 30, 45, 60],
  );
  const s = opened();
  assert.throws(() => book(s, "a", sunday("17:59")), /aprono alle 18:00/);
  assert.equal(book(s, "a", sunday("18:00")).bookings[0].studentId, "a");
  assert.throws(() => book(s, "b", sunday("18:29")), /aprono alle 18:30/);
  assert.equal(book(s, "b", sunday("18:30")).bookings.length, 1);
  assert.throws(() => book(s, "c", sunday("18:59")), /aprono alle 19:00/);
  assert.equal(book(s, "c", sunday("19:00")).bookings.length, 1);
  // Lo studente vede il suo orario, mai la priorità.
  const seen = studentProjection(s, "b");
  assert.equal(lessonOf(s).opensAt, "2082-12-27T17:00:00.000Z");
  assert.equal(seen.lessons[0].opensAt, "2082-12-27T17:30:00.000Z");
  assert.ok(!JSON.stringify(seen).includes("bookingPriority"));
});

test("«Apri ora» serve le settimane rimaste chiuse, una volta sola", () => {
  const s = on(state());
  const open = (x, venue) =>
    applyOpeningsCommand(
      x,
      { action: "open", week: "2082-12-28", venue },
      sunday("20:00"),
    );
  assert.throws(() => open(s, "monza"), /Pubblica prima/);
  const next = open(s, "milano");
  assert.equal(lessonOpeningsOf(next).openings.at(-1).recipients, 3);
  assert.throws(() => open(next, "milano"), /già aperte/);
  assert.equal(book(next, "a", sunday("20:01")).bookings.length, 1);
});

test("la settimana in corso resta aperta quando si attiva", () => {
  const s = state();
  const friday = "2082-12-25T17:00:00.000Z";
  s.admins[0].availability = [slot(friday)];
  const next = on(s);
  const lesson = `availability:owner:${Date.parse(friday)}:60`;
  const booked = prepareStudentBooking(
    next,
    "c",
    lesson,
    false,
    Date.parse("2082-12-22T10:00:01Z"),
  );
  assert.equal(booked.bookings.length, 1);
  assert.deepEqual(newOpenings(s, next), []);
});

test("posti finiti: lista d'attesa, e chi rinuncia fa entrare il primo", () => {
  let s = opened();
  s = book(s, "a", sunday("19:00"));
  s = book(s, "b", sunday("19:01"));
  assert.throws(() => book(s, "c", sunday("19:02")), /al completo/);
  s = book(s, "c", sunday("19:02"), { waitlist: true });
  assert.ok(isCrmState(s));
  assert.equal(waitingFor(s, id).length, 1);
  const seen = studentProjection(s, "c").lessons[0];
  assert.deepEqual(
    [seen.waiting, seen.enrolled, seen.occupied],
    [true, false, 2],
  );
  assert.throws(
    () => book(s, "c", sunday("19:03"), { waitlist: true }),
    /già in lista/,
  );
  // Nessun posto libero: non cambia niente.
  assert.equal(promoteWaiting(s, +sunday("19:04")).promoted.length, 0);
  const freed = book(s, "a", sunday("20:00"), { cancelled: true });
  const { state: next, promoted } = promoteWaiting(freed, +sunday("20:00"));
  assert.deepEqual(
    promoted.map((p) => p.student.id),
    ["c"],
  );
  assert.equal(waitingFor(next, id).length, 0);
  assert.equal(next.bookings.filter((b) => !b.cancelled).length, 2);
  assert.equal(
    next.students.find((x) => x.id === "c").history.at(-1).text,
    "Iscritto dalla lista d’attesa",
  );
  // Nelle ultime 12 ore non entra nessuno da solo: non potrebbe più disdire.
  const late = Date.parse(tuesday) - 11 * 3_600_000;
  assert.equal(promoteWaiting(freed, late).promoted.length, 0);
});

test("la lista salta chi non può più entrare; si può uscire da soli", () => {
  let s = opened();
  s = book(s, "a", sunday("19:00"));
  s = book(s, "b", sunday("19:01"));
  s.students.push(student("f", "Milano"));
  s = book(s, "c", sunday("19:02"), { waitlist: true });
  s = book(s, "f", sunday("19:03"), { waitlist: true });
  const out = book(s, "c", sunday("19:10"), { cancelled: true });
  assert.deepEqual(
    waitingFor(out, id).map((b) => b.studentId),
    ["f"],
  );
  assert.equal(
    leaveWaitlist(s, waitingFor(s, id)[0].id).bookings.filter(
      (b) => b.waitingSince,
    ).length,
    1,
  );
  const freed = book(s, "a", sunday("20:00"), { cancelled: true });
  freed.students.find((x) => x.id === "c").archived = true;
  assert.deepEqual(
    promoteWaiting(freed, +sunday("20:00")).promoted.map((p) => p.student.id),
    ["f"],
  );
});

test("l'email elenca i giorni della settimana e porta alle iscrizioni", () => {
  const s = state();
  const slots = weekSlots(s, "2082-12-28", "milano", +sunday("17:00"));
  const mail = openingEmail(
    "Anna",
    { week: "2082-12-28", venue: "milano" },
    slots,
    "https://crm.example.com/",
  );
  assert.match(mail.subject, /Milano.*28 dicembre – 3 gennaio/);
  assert.match(mail.text, /martedì 29: 18:00/);
  assert.match(mail.text, /crm\.example\.com\/area-studente\/prenotazioni/);
});

test("un pacchetto con ore rimaste torna tra i promemoria nel suo giorno", () => {
  const s = state();
  s.students[0].lessonWallet = {
    credits: [
      {
        id: "p",
        name: "Milano 10 ore",
        kind: "package",
        unit: "minutes",
        quantity: 600,
        price: 75_000,
        individual: true,
        purchasedAt: "2081-12-20T12:00:00.000Z",
        expiresAt: "2082-12-20",
        payments: [],
      },
    ],
    lessons: [],
  };
  const packs = (today) =>
    upcomingReminders(s, today).filter((r) => r.kind === "pack");
  assert.equal(packs("2082-12-01").length, 0);
  assert.equal(packs("2082-12-12")[0].detail, "Milano 10 ore · restano 10 h");
  // Passata la data resta finché ci sono ore: il pacchetto non scade.
  assert.equal(packs("2083-01-15").length, 1);
  s.students[0].lessonWallet.credits[0].usedBefore = 600;
  assert.equal(packs("2082-12-12").length, 0);
});

test("listini e aperture non toccano le schede degli studenti", () => {
  const s = state();
  const next = withPriceList(opened(), defaultPriceList);
  for (const x of s.students) assert.deepEqual(studentChanges(s, next, x), []);
});
