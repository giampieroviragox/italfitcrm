import assert from "node:assert/strict";
import test from "node:test";
import {
  mcpChatMessages,
  mcpClientProfile,
  mcpPlansToPrepare,
} from "../src/modules/crm/mcp-client.ts";
import { cycleEnd } from "../src/modules/crm/plan-cycles.ts";

const today = "2026-12-07";
const cycle = (id, studentId, startsOn) => ({
  id,
  studentId,
  planId: "p",
  month: startsOn.slice(0, 7),
  startsOn,
  endsOn: cycleEnd(startsOn),
  createdAt: `${startsOn}T10:00:00.000Z`,
  snapshot: { title: `Piano ${id}`, description: "", sessions: [] },
});
const state = {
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
  properties: [
    {
      id: "data-di-nascita",
      name: "Data di nascita",
      type: "date",
      description: "",
      group: "",
      required: false,
      options: [],
      archived: false,
    },
    {
      id: "nome-confidenziale",
      name: "Nome confidenziale",
      type: "text",
      description: "",
      group: "",
      required: false,
      options: [],
      archived: false,
    },
    {
      id: "obiettivo",
      name: "Obiettivo",
      type: "text",
      description: "",
      group: "",
      required: false,
      options: [],
      archived: false,
    },
    {
      id: "telefono-2",
      name: "Telefono di lavoro",
      type: "phone",
      description: "",
      group: "",
      required: false,
      options: [],
      archived: false,
    },
  ],
  admins: [],
  students: [
    {
      id: "chiara",
      firstName: "Carola",
      lastName: "Test",
      email: "carola@example.com",
      phone: "+39 333 1234567",
      tierId: "online",
      status: "active",
      joinedAt: "2026-09-01",
      coach: "Giorgio Galbiati",
      properties: {
        "data-di-nascita": "1990-06-15",
        "nome-confidenziale": "Chicca",
        obiettivo: "Hyrox sotto 1h20",
        "telefono-2": "+39 02 000000",
      },
      onlineSubscriptions: [
        {
          id: "s",
          createdAt: "2026-09-01T10:00:00.000Z",
          durationMonths: 6,
          startsOn: "2026-10-19",
          endsOn: "2027-04-04",
          coachId: "coach",
          price: 69000,
          plansBefore: 1,
          payments: [{ amount: 69000, date: "2026-10-16T11:00:00.000Z" }],
        },
      ],
      maxes: [
        {
          id: "m1",
          exercise: "Back Squat",
          reps: 5,
          kg: 60,
          date: "2026-10-20",
          createdAt: "2026-10-20T10:00:00.000Z",
        },
        {
          id: "m2",
          exercise: "Back Squat",
          reps: 5,
          kg: 65,
          date: "2026-11-20",
          createdAt: "2026-11-20T10:00:00.000Z",
        },
      ],
      races: [
        {
          id: "r1",
          name: "Hyrox Milano",
          date: "2026-12-12",
          location: "Milano",
          createdAt: "2026-11-01T10:00:00.000Z",
        },
        {
          id: "r0",
          name: "10 km",
          date: "2026-05-01",
          location: "Monza",
          createdAt: "2026-04-01T10:00:00.000Z",
        },
      ],
      notes: [
        {
          id: "n2",
          text: "Seconda parte",
          createdAt: "2026-12-10T10:00:00.000Z",
          actorName: "Giampiero Virago",
        },
        {
          id: "n1",
          text: "Prima parte",
          createdAt: "2026-12-01T10:00:00.000Z",
        },
      ],
    },
  ],
  assignments: [cycle("1", "chiara", "2026-11-16")],
};

test("la scheda del cliente ha pacchetto, prossimo ciclo, massimali, gare e note, senza contatti né importi", () => {
  const p = mcpClientProfile(state, "chiara", today);
  assert.equal(p.trovato, true);
  assert.equal(p.nomeConfidenziale, "Chicca");
  assert.equal(p.eta, 36);
  assert.deepEqual(p.proprieta, { Obiettivo: "Hyrox sotto 1h20" });
  assert.deepEqual(p.pacchetto, {
    durataMesi: 6,
    inizio: "2026-10-19",
    fine: "2027-04-04",
    stato: "Attivo",
    pianiInclusi: 6,
    pianiConsegnati: 2,
    diCuiPrimaDelCrm: 1,
    pianiRimanenti: 4,
    prossimoCiclo: {
      inizio: "2026-12-14",
      fine: "2027-01-10",
      numeroPiano: 3,
      inclusoNelPacchetto: true,
    },
  });
  assert.deepEqual(p.massimali[0].attuali, {
    "5RM": { kg: 65, data: "2026-11-20" },
  });
  assert.deepEqual(
    p.gare.map((g) => [g.nome, g.passata]),
    [
      ["10 km", true],
      ["Hyrox Milano", false],
    ],
  );
  assert.deepEqual(
    p.noteDelloStaff.map((n) => n.testo),
    ["Prima parte", "Seconda parte"],
  );
  const text = JSON.stringify(p);
  for (const hidden of [
    "carola@example.com",
    "333 1234567",
    "02 000000",
    "69000",
    "1990-06-15",
  ])
    assert.equal(text.includes(hidden), false, hidden);
  assert.equal(mcpClientProfile(state, "nessuno", today).trovato, false);
});

test("i programmi da preparare seguono la lista Da fare con il numero del piano", () => {
  assert.deepEqual(
    mcpPlansToPrepare(state, today).map((r) => [
      r.nome,
      r.inizioProssimoCiclo,
      r.piano,
      r.inRitardo,
      r.ultimoPiano,
    ]),
    [["Carola Test", "2026-12-14", "3 di 6", false, "Piano 1"]],
  );
});

test("la chat indica chi scrive, il testo e le foto", () => {
  const messages = [
    {
      id: "a",
      seq: 1,
      clientId: "x",
      authorKind: "staff",
      authorRecord: "coach",
      mine: false,
      body: "Ciao Chicca, tra una settimana rinnoviamo!",
      createdAt: "2026-12-07T08:00:00.000Z",
    },
    {
      id: "b",
      seq: 2,
      clientId: "y",
      authorKind: "student",
      authorRecord: "chiara",
      mine: false,
      body: "Vorrei più corsa",
      createdAt: "2026-12-07T09:00:00.000Z",
      photo: { width: 10, height: 10 },
    },
  ];
  assert.deepEqual(
    mcpChatMessages(messages, { "staff:coach": { name: "Giorgio Galbiati" } }),
    [
      {
        numero: 1,
        data: "2026-12-07T08:00:00.000Z",
        autore: "coach (Giorgio Galbiati)",
        testo: "Ciao Chicca, tra una settimana rinnoviamo!",
      },
      {
        numero: 2,
        data: "2026-12-07T09:00:00.000Z",
        autore: "cliente",
        testo: "Vorrei più corsa",
        foto: 1,
      },
    ],
  );
});
