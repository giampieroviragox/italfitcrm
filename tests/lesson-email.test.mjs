import assert from "node:assert/strict";
import test from "node:test";
import { lessonEmail, newBookings } from "../src/modules/crm/lesson-email.ts";
import { lessonTitle } from "../src/modules/crm/lesson-booking.ts";

test("il titolo della lezione è Lezione / sede / cognomi", () => {
  assert.equal(lessonTitle("Milano", ["Rossi"]), "Lezione / Milano / Rossi");
  assert.equal(
    lessonTitle("Monza", ["Rossi", "Bianchi"]),
    "Lezione / Monza / Rossi, Bianchi",
  );
  assert.equal(lessonTitle("Milano", []), "Lezione / Milano");
});

test("solo le nuove iscrizioni attive a lezioni future ricevono l'email", () => {
  const lesson = (id, startsAt, extra = {}) => ({
    id,
    title: "L",
    startsAt,
    durationMinutes: 60,
    capacity: 8,
    coach: "Giorgio Galbiati",
    location: "Milano",
    cancelled: false,
    ...extra,
  });
  const student = (id, extra = {}) => ({
    id,
    firstName: id,
    lastName: "Test",
    email: `${id}@example.com`,
    ...extra,
  });
  const booking = (id, lessonId, studentId, extra = {}) => ({
    id,
    lessonId,
    studentId,
    createdAt: "2026-12-14T10:00:00.000Z",
    cancelled: false,
    ...extra,
  });
  const before = {
    students: [],
    lessons: [],
    bookings: [booking("old", "l1", "anna")],
  };
  const saved = {
    students: [
      student("anna"),
      student("bea"),
      student("carlo", { archived: true }),
    ],
    lessons: [
      lesson("l1", "2026-12-20T17:00:00.000Z"),
      lesson("past", "2026-12-01T17:00:00.000Z"),
      lesson("off", "2026-12-20T17:00:00.000Z", { cancelled: true }),
    ],
    bookings: [
      booking("old", "l1", "anna"),
      booking("new", "l1", "bea"),
      booking("annullata", "l1", "anna", { cancelled: true }),
      booking("passata", "past", "bea"),
      booking("lezione-annullata", "off", "bea"),
      booking("archiviato", "l1", "carlo"),
      booking("rientro", "l1", "bea"),
    ],
  };
  const items = newBookings(before, saved, Date.parse("2026-12-14T12:00:00Z"));
  // Anche chi viene reiscritto dopo un annullamento riceve l'email.
  assert.deepEqual(
    items.map((i) => i.booking.id),
    ["new", "rientro"],
  );
});

test("l'email riporta giorno, sede e coach", () => {
  const email = lessonEmail(
    "Bea",
    {
      startsAt: "2026-12-17T17:00:00.000Z",
      durationMinutes: 60,
      location: "Milano",
      coach: "Giorgio Galbiati",
    },
    "https://italfitcrm.vercel.app",
  );
  assert.match(email.subject, /^Lezione confermata: giovedì 17 dicembre/);
  assert.match(email.text, /Ciao Bea/);
  assert.match(email.text, /Dove: Team Italfit Milano/);
  assert.match(email.text, /Coach: Giorgio Galbiati/);
  assert.match(email.html, /18:00/);
});
