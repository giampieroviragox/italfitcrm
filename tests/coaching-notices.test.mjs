import assert from "node:assert/strict";
import test from "node:test";
import {
  callName,
  coachingNotices,
  nicknamePropertyId,
} from "../src/modules/crm/coaching-notices.ts";
import { cycleEnd } from "../src/modules/crm/plan-cycles.ts";

const sub = (id, startsOn, endsOn, durationMonths, extra = {}) => ({
  id,
  startsOn,
  endsOn,
  durationMonths,
  coachId: "coach",
  price: 39000,
  createdAt: "2026-01-01T10:00:00.000Z",
  ...extra,
});
const cycle = (id, studentId, startsOn, extra = {}) => ({
  id,
  studentId,
  planId: "p",
  month: startsOn.slice(0, 7),
  startsOn,
  endsOn: cycleEnd(startsOn),
  createdAt: `${startsOn}T10:00:00.000Z`,
  snapshot: { title: "Piano", description: "", sessions: [] },
  ...extra,
});
const student = (id, subscriptions, extra = {}) => ({
  id,
  firstName: id[0].toUpperCase() + id.slice(1),
  lastName: "Test",
  email: `${id}@example.com`,
  tierId: "online",
  status: "active",
  joinedAt: "2026-01-01",
  coach: "",
  properties: {},
  onlineSubscriptions: subscriptions,
  ...extra,
});
const state = (students, assignments) => ({
  version: 1,
  tiers: [],
  properties: [],
  admins: [],
  students,
  assignments,
});

test("una settimana prima del nuovo ciclo: rinnovo se il pacchetto continua, chiusura se finisce", () => {
  // Cicli dal 16/11 al 13/12: il nuovo inizia il 14/12, oggi è il 7/12.
  const today = "2026-12-07";
  const s = state(
    [
      // Pacchetto da 3: primo piano in corso, ne restano altri.
      student("chiara", [sub("a", "2026-11-16", "2027-02-07", 3)], {
        properties: { [nicknamePropertyId]: "Chicca" },
      }),
      // Pacchetto da 3 con due piani prima del CRM: questo è l'ultimo.
      student("marco", [
        sub("b", "2026-09-21", "2026-12-13", 3, { plansBefore: 2 }),
      ]),
      // Ha già rinnovato: il nuovo pacchetto copre il prossimo ciclo.
      student("luca", [
        sub("c", "2026-09-21", "2026-12-13", 3, { plansBefore: 2 }),
        sub("d", "2026-12-14", "2027-03-07", 3),
      ]),
      // Ciclo che finisce tra più di una settimana: ancora niente.
      student("anna", [sub("e", "2026-11-30", "2027-02-21", 3)]),
      // Archiviato: mai.
      student("archivio", [sub("f", "2026-11-16", "2027-02-07", 3)], {
        archived: true,
      }),
    ],
    [
      cycle("1", "chiara", "2026-11-16"),
      cycle("2", "marco", "2026-11-16"),
      cycle("3", "luca", "2026-11-16"),
      cycle("4", "anna", "2026-11-30"),
      cycle("5", "archivio", "2026-11-16"),
    ],
  );
  const notices = coachingNotices(s, today);
  assert.deepEqual(
    notices.map((n) => [n.student.id, n.kind, n.nextOn]),
    [
      ["chiara", "renewal", "2026-12-14"],
      ["marco", "end", "2026-12-14"],
      ["luca", "renewal", "2026-12-14"],
    ],
  );
  assert.match(notices[0].body, /^Ciao Chicca, tra una settimana rinnoviamo/);
  assert.match(notices[1].body, /^Ciao Marco, tra una settimana si chiude/);
  assert.equal(notices[1].coachId, "coach");
  // Chiave stabile per ciclo: lo stesso messaggio non parte due volte.
  assert.equal(notices[0].key, "renewal:chiara:2026-12-14");
  // Il giorno prima del ciclo è ancora nella finestra, il giorno stesso no.
  assert.equal(coachingNotices(s, "2026-12-13").length, 3);
  assert.equal(coachingNotices(s, "2026-12-14").length, 0);
  assert.equal(coachingNotices(s, "2026-12-06").length, 0);
});

test("i programmi guidati e chi non ha abbonamento non ricevono messaggi", () => {
  const s = state(
    [
      student("guidato", [sub("a", "2026-11-16", "2027-02-07", 3)]),
      student("senza", []),
    ],
    [
      cycle("1", "guidato", "2026-11-16", { guidedCategory: "hyrox" }),
      cycle("2", "senza", "2026-11-16"),
    ],
  );
  assert.deepEqual(coachingNotices(s, "2026-12-07"), []);
});

test("il nome confidenziale sostituisce il nome nei messaggi", () => {
  assert.equal(
    callName({
      firstName: "Carola",
      properties: { [nicknamePropertyId]: " Chicca " },
    }),
    "Chicca",
  );
  assert.equal(callName({ firstName: "Carola", properties: {} }), "Carola");
});
