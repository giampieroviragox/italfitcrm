import test from "node:test";
import assert from "node:assert/strict";
import {
  publicStudentCoach,
  validCoachImage,
} from "../src/modules/crm/student-coach.ts";
import {
  studentProjection,
  parseStudentPortalData,
} from "../src/modules/crm/student-portal-model.ts";
import { validateStaffUpdate } from "../src/modules/crm/server/validation.ts";
const state = () => ({
  version: 1,
  students: [
    {
      id: "s",
      firstName: "Test",
      lastName: "Studente",
      email: "s@example.com",
      tierId: "online",
      status: "active",
      joinedAt: "2026-11-01",
      coach: "Coach assegnato",
      properties: {},
    },
  ],
  admins: [
    {
      id: "owner",
      name: "Coach assegnato",
      email: "private@example.com",
      role: "owner",
      status: "active",
      avatarUrl: "https://example.com/coach.jpg",
    },
    {
      id: "other",
      name: "Altro coach",
      email: "other@example.com",
      role: "admin",
      status: "active",
      avatarUrl: "https://example.com/other.jpg",
    },
  ],
  properties: [],
  tiers: [
    {
      id: "online",
      name: "Online",
      description: "",
      archived: false,
      entitlements: { plans: true, lessons: false, monthlyBookingLimit: null },
    },
  ],
});
test("la vista studente mostra Giorgio anche con un altro coach assegnato", () => {
  const s = state(),
    data = studentProjection(s, "s");
  assert.deepEqual(data.coach, {
    name: "Giorgio Galbiati",
    avatarUrl: "/coaches/giorgio-galbiati.jpg",
  });
  assert.equal("email" in data.coach, false);
  assert.equal(JSON.stringify(data).includes("other.jpg"), false);
  assert.equal(parseStudentPortalData(data), data);
  s.students[0].coach = "Altro coach";
  assert.deepEqual(studentProjection(s, "s").coach, data.coach);
  assert.equal(s.students[0].coach, "Altro coach");
});
test("Giorgio Galbiati è il predefinito e la foto richiede un profilo univoco", () => {
  const s = state();
  assert.deepEqual(publicStudentCoach(s.admins), {
    name: "Giorgio Galbiati",
    avatarUrl: "/coaches/giorgio-galbiati.jpg",
  });
  s.admins[1].name = "Giorgio";
  assert.deepEqual(publicStudentCoach(s.admins), {
    name: "Giorgio Galbiati",
    avatarUrl: "https://example.com/other.jpg",
  });
  s.admins.push({ ...s.admins[1], name: "Giorgio Galbiati" });
  assert.equal(
    publicStudentCoach(s.admins).avatarUrl,
    "/coaches/giorgio-galbiati.jpg",
  );
});
test("URL foto e payload del coach sono validati", () => {
  for (const url of [
    "javascript:alert(1)",
    "data:image/png;base64,x",
    "//example.com/a.jpg",
    "http://example.com/a.jpg",
    null,
    22,
  ])
    assert.equal(validCoachImage(url), false);
  assert.equal(validCoachImage("/coaches/photo.jpg"), true);
  const d = studentProjection(state(), "s");
  d.coach.avatarUrl = "javascript:alert(1)";
  assert.throws(() => parseStudentPortalData(d), /non validi/);
});
test("la foto del team rispetta gli stessi permessi dei dati amministratore", () => {
  const s = state(),
    proposed = structuredClone(s);
  proposed.admins[0].avatarUrl = "https://example.com/new.jpg";
  assert.throws(
    () =>
      validateStaffUpdate(s, proposed, { role: "admin", record_id: "other" }),
    /Solo il proprietario/,
  );
  assert.equal(
    validateStaffUpdate(s, proposed, { role: "owner", record_id: "owner" })
      .admins[0].avatarUrl,
    "https://example.com/new.jpg",
  );
});
