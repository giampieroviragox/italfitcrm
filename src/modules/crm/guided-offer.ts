import type { GuidedCategory } from "./plan-cycles.ts";

/** What the sale page says of each program, as on the Team Italfit website. */
export const guidedOffers: Record<
  GuidedCategory,
  { summary: string; facts: string[]; includes: string[] }
> = {
  hyrox: {
    summary:
      "Prepara la tua prossima gara HYROX e migliora corsa, forza e stazioni.",
    facts: ["4-6 sessioni a settimana", "55-75 minuti", "Palestra e corsa"],
    includes: ["Settimana di test e carichi consigliati sui tuoi massimali"],
  },
  hybrid: {
    summary: "Pesi e corsa nello stesso programma, per crescere in entrambi.",
    facts: ["4-5 sessioni a settimana", "60-75 minuti", "Palestra e corsa"],
    includes: ["Settimana di test e carichi consigliati sui tuoi massimali"],
  },
  "old-school": {
    summary: "Forza e ipertrofia con i grandi esercizi di base.",
    facts: ["4-5 sessioni a settimana", "60-75 minuti", "Palestra"],
    includes: ["Settimana di test e carichi consigliati sui tuoi massimali"],
  },
  "home-edition": {
    summary: "Forza, tono e fiato a casa tua.",
    facts: ["4-5 sessioni a settimana", "40-60 minuti", "A casa"],
    includes: ["Bastano due manubri e un po’ di spazio"],
  },
};
/** Included in every program. */
export const guidedIncludes = [
  "Un blocco nuovo ogni 4 settimane, in progressione",
  "Allenamenti guidati passo passo, sul telefono",
];
