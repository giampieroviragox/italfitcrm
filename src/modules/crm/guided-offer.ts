import type { GuidedCategory } from "./plan-cycles.ts";

/** What the sale page says of each program, as on the Team Italfit website. */
export const guidedOffers: Record<
  GuidedCategory,
  { summary: string; facts: string[] }
> = {
  hyrox: {
    summary:
      "Per preparare la tua prossima gara HYROX e migliorare corsa e stazioni.",
    facts: ["4-6 sessioni a settimana", "55-75 minuti", "Palestra e corsa"],
  },
  hybrid: {
    summary: "Pesi e corsa insieme, per crescere in forza e resistenza.",
    facts: ["4-5 sessioni a settimana", "60-75 minuti", "Palestra e corsa"],
  },
  "old-school": {
    summary: "Forza e ipertrofia con i grandi esercizi di base.",
    facts: ["4-5 sessioni a settimana", "60-75 minuti", "Palestra"],
  },
  "home-edition": {
    summary: "Ti alleni a casa con due manubri.",
    facts: ["4-5 sessioni a settimana", "40-60 minuti", "Casa"],
  },
};
