import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  annotateLoads,
  annotateMaxes,
  studentSessions,
} from "../src/modules/crm/guided-loads.ts";
import { planPaces, runnerPace } from "../src/modules/crm/run-paces.ts";

const run = (id, value, date = "2026-12-01") => ({
  id: `${id}-${date}`,
  test: id,
  date,
  value,
  createdAt: `${date}T10:00:00.000Z`,
});
// 3 km 4:40/km, 5 km 5:00/km, 10 km 5:18/km, mezza 5:33/km.
const results = [
  run("run-3k", 840),
  run("run-5k", 1500),
  run("run-10k", 3180),
  run("run-21k", 7020),
];
const program = (zones) => ({
  program: {
    goal: "",
    startsOn: "2026-12-14",
    endsOn: "2027-01-10",
    guidance: "",
    paceZones: zones.map(([name, pace]) => ({ name, pace })),
  },
});
const shown = (text, plan = {}, about = "") =>
  planPaces(plan, results).annotate(text, about).text.replaceAll("\u00a0", " ");

test("ogni distanza ha il ritmo dello studente, inserito o stimato", () => {
  assert.equal(runnerPace(results, 10).pace, 318);
  assert.equal(Math.round(runnerPace(results, 21.0975).pace), 333);
  // Maratona mai corsa: stima dalla distanza più vicina dello stesso giorno.
  const marathon = runnerPace(results, 42.195);
  assert.equal(marathon.result, undefined);
  assert.equal(
    Math.round(marathon.pace),
    Math.round((7020 * 2 ** 1.06) / 42.195),
  );
  // Vale l'ultimo tempo inserito su quella distanza.
  const newer = [...results, run("run-10k", 3000, "2026-12-10")];
  assert.equal(runnerPace(newer, 10).pace, 300);
  assert.equal(runnerPace([], 10), undefined);
});

test("le distanze scritte nel piano prendono il ritmo tra parentesi", () => {
  for (const [text, expected] of [
    ["6 × 800 m P3K − 5″/km", "6 × 800 m P3K − 5″/km (≈ 4:35/km)"],
    ['P3K + 40–45″/km. Rest 60"', 'P3K + 40–45″/km (≈ 5:20–5:25/km). Rest 60"'],
    ["5 × 1000 m @ P5K", "5 × 1000 m @ P5K (≈ 5:00/km)"],
    ["4 x 1 km a ritmo 10 km", "4 x 1 km a ritmo 10 km (≈ 5:18/km)"],
    ["10K effort", "10K effort (≈ 5:18/km)"],
    ["3 km a ritmo mezza", "3 km a ritmo mezza (≈ 5:33/km)"],
    ["8 km al passo maratona", "8 km al passo maratona (≈ 5:47/km)"],
    ["ritmo 3K–5K effort", "ritmo 3K–5K (≈ 4:40–5:00/km) effort"],
  ])
    assert.equal(shown(text), expected);
});

test("restano com'erano i passi già scritti, gli attrezzi e i recuperi", () => {
  const plan = program([["RP · ritmo gara", "P3K + 10–15″/km"]]);
  for (const text of [
    "passo 10 km: 4:58-5:05/km",
    "10K effort (4’02”–4’10”)",
    "1000 m ski a passo gara",
    "250 m rower @ RP",
    "corsa a RP – 90″ di recupero",
    "ultima serie in P1",
    "15 min facili",
  ])
    assert.equal(shown(text, plan), text);
  // Old School: RP è il rest-pause, non un passo.
  const rest = { intro: 'RP (Rest-pause): serie al limite, 15" di pausa' };
  assert.equal(
    shown("4 × 10, ultima serie in RP", rest),
    "4 × 10, ultima serie in RP",
  );
});

test("le zone del programma valgono dove la sessione le nomina", () => {
  const plan = program([
    ["Z2 easy", "6:20-6:50/km"],
    ["Z4 soglia", "P3 + 18”"],
    ["RP · ritmo gara", "P3K + 10–15″/km"],
  ]);
  assert.equal(
    shown("10’ Z2 + 3×10’ a soglia, 5’ Z2", plan),
    "10’ Z2 (≈ 6:20–6:50/km) + 3×10’ a soglia (≈ 4:58/km), 5’ Z2",
  );
  assert.equal(
    shown("6 × 1000 m @ RP − 5 s/km", plan),
    "6 × 1000 m @ RP − 5 s/km (≈ 4:45–4:50/km)",
  );
  assert.equal(
    shown("3 × (corsa 200 m a RP)", plan),
    "3 × (corsa 200 m a RP ≈ 4:50–4:55/km)",
  );
  const zones = planPaces(plan, results).zones;
  assert.deepEqual(
    zones.map((z) => z.own),
    [undefined, "4:58/km", "4:50–4:55/km"],
  );
});

test("i blocchi guidati: zone lette dall'introduzione, mai dall'esempio", () => {
  const block = (name) =>
    JSON.parse(
      readFileSync(
        new URL(`../docs/programmi-guidati/${name}.json`, import.meta.url),
        "utf8",
      ),
    );
  const own = (plan, list) =>
    Object.fromEntries(
      planPaces(plan, list).zones.map((z) => [z.name.split(" ")[0], z.own]),
    );
  // Hybrid: secondi dal 2 km TT (4:30/km).
  const hybrid = [run("run-2k", 540)];
  assert.deepEqual(own(block("hybrid-blocco-1"), hybrid), {
    Z2: "5:15–5:40/km",
    Z3: "4:50–5:05/km",
    Z4: "4:35–4:50/km",
    Z5: "4:25–4:35/km",
  });
  assert.equal(own(block("hybrid-blocco-1"), []).Z3, undefined);
  for (const name of ["hyrox-blocco-1", "hyrox-blocco-2"])
    assert.deepEqual(own(block(name), [...results, run("run-1k", 240)]), {
      Z2: "5:40–6:10/km",
      Soglia: "5:00–5:10/km",
      RP: "4:50–4:55/km",
      Interval: "4:40–4:50/km",
      Speed: "4:00/km",
    });
});

test("senza tempi il piano resta uguale e dice quale registrare", () => {
  const [session] = studentSessions(
    {
      sessions: [
        {
          id: "s",
          name: "Corsa",
          kind: "run",
          exercises: [
            {
              id: "e",
              name: "Ripetute",
              sets: 1,
              reps: "5 × 1 km P10K",
              restSeconds: 0,
              notes: "",
            },
          ],
        },
      ],
    },
    undefined,
    [],
    planPaces({}, []),
  );
  assert.equal(session.exercises[0].shown, undefined);
  assert.equal(session.exercises[0].missingPace, "10 km");
});

test("un RM scritto da solo mostra il peso, i test e le definizioni no", () => {
  const basis = (rm) => ({ 1: 110, 3: 100, 5: 92 })[rm];
  assert.equal(annotateMaxes("3 × 3RM", basis), "3 × 3RM (≈ 100 kg)");
  assert.equal(
    annotateMaxes("2 serie al 5 RM", basis, true),
    "2 serie al 5 RM (≈ 92 kg)",
  );
  for (const text of [
    "85% (≈ 78 kg) del 5RM",
    "72% 5RM",
    "Test 5RM",
    "build-up fino al 5RM",
    "trova un 3RM tecnico",
    "FS 5RM = Back Squat 5RM × 0,80",
    "10RM",
  ])
    assert.equal(annotateMaxes(text, basis), text);
  assert.equal(
    annotateMaxes("Annota il peso: è il tuo 5RM.", basis, true),
    "Annota il peso: è il tuo 5RM.",
  );
});

test("percentuali di ripetizioni e di ergometri non sono chili", () => {
  for (const text of ["4 × 50% delle max reps", "400 m @ 75%", "250 m all'85%"])
    assert.equal(annotateLoads(text, 100), text);
  const exercise = (extra) => ({
    id: "e",
    name: "SkiErg + Row",
    sets: 1,
    reps: "4 giri @ 82%",
    restSeconds: 0,
    notes: "",
    ...extra,
  });
  const missing = (e) =>
    studentSessions(
      { sessions: [{ id: "s", name: "S", exercises: [e] }] },
      undefined,
      [],
    )[0].exercises[0].missingMax;
  assert.equal(missing(exercise({})), undefined);
  // Nel test il massimale si cerca: non si chiede di registrarlo prima.
  const squat = { name: "Back Squat", reps: "5 @ 80%" };
  assert.equal(missing(exercise(squat)), "1RM di Back Squat");
  assert.equal(missing(exercise({ ...squat, test: { rm: 5 } })), undefined);
});

test("il riscaldamento scritto in testo resta diviso per righe", () => {
  const plan = {
    ...program([["Z2", "P3K + 60–90″/km"]]),
    sessions: [
      {
        id: "s",
        name: "Corsa",
        kind: "run",
        preparation: "10’ Z2 + 3 allunghi\nSkip · 2 × 20 m",
        exercises: [],
      },
    ],
  };
  const [session] = studentSessions(
    plan,
    undefined,
    [],
    planPaces(plan, results),
  );
  assert.equal(session.preparation, undefined);
  assert.deepEqual(
    session.warmup.map((w) => [w.name.replaceAll("\u00a0", " "), w.reps]),
    [
      ["10’ Z2 (≈ 5:40–6:10/km) + 3 allunghi", ""],
      ["Skip", "2 × 20 m"],
    ],
  );
});
