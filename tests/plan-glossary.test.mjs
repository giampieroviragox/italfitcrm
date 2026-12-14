import assert from "node:assert/strict";
import test from "node:test";
import { planGlossary } from "../src/modules/crm/plan-glossary.ts";

const exercise = (name, reps, notes = "", extra = {}) => ({
  id: name,
  name,
  sets: 3,
  reps,
  restSeconds: 60,
  notes,
  ...extra,
});

test("la legenda elenca solo i termini usati nel piano", () => {
  const sessions = [
    {
      id: "a",
      name: "Forza",
      preparation: "Corsa easy 10′",
      exercises: [
        exercise("Back squat", "5 @ 75%", "RPE 8, tempo 3-1-1"),
        exercise("Panca", "8", "RIR 2 + RP", { group: "Superset A · 3 giri" }),
      ],
    },
  ];
  const terms = planGlossary(
    {
      goal: "",
      startsOn: "2026-12-07",
      endsOn: "2027-01-03",
      guidance: "Lavori in EMOM e AMRAP.",
      paceZones: [{ name: "Z2", pace: "6:00/km" }],
    },
    undefined,
    sessions,
  ).map((t) => t.term);
  assert.deepEqual(terms, [
    "RPE",
    "RIR",
    "EMOM",
    "AMRAP",
    "Superset",
    "Rest-pause",
    "Tempo (es. 3-1-1)",
    "Zone Z1–Z5",
    "Easy",
  ]);
  // «+ RP» è il rest-pause, non il ritmo gara.
  assert.equal(terms.includes("RP (ritmo gara)"), false);
  assert.deepEqual(
    planGlossary(undefined, undefined, [
      { id: "b", name: "Mobilità", exercises: [exercise("Gatto", "10")] },
    ]),
    [],
  );
});
