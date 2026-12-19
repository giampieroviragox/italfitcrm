import type { WorkoutProgram, WorkoutSession } from "./fitness-model.ts";

/**
 * The legend of a plan (call with Giorgio, 30/11: «RPE = sforzo percepito»
 * shown as plain text was hard to read). Only the terms found in the plan
 * are listed, each with a short explanation.
 */
export interface GlossaryTerm {
  term: string;
  meaning: string;
}

const terms: (GlossaryTerm & { pattern: RegExp })[] = [
  {
    term: "RPE",
    pattern: /\bRPE\b/,
    meaning:
      "Sforzo percepito da 1 a 10: 6–7 impegnativo ma controllato, 8–9 molto duro, 10 massimo.",
  },
  {
    term: "RIR",
    pattern: /\bRIR\b/,
    meaning:
      "Ripetizioni in riserva: quante ne potresti ancora fare a fine serie (RIR 2 = ti fermi con 2 ripetizioni ancora nel serbatoio).",
  },
  {
    term: "1RM, 3RM, 5RM",
    pattern: /\b[135]\s?RM\b|\b(?:FS|B|W)[135]\b/,
    meaning:
      "Il carico massimo per 1, 3 o 5 ripetizioni. Le percentuali (es. 70%) si riferiscono a questi massimali.",
  },
  {
    term: "EMOM",
    pattern: /\bEMOM\b/i,
    meaning:
      "Every Minute On the Minute: a ogni inizio minuto fai il lavoro indicato e recuperi nel tempo che resta.",
  },
  {
    term: "E2MOM, E3MOM",
    pattern: /\bE\d+MOM\b|\bEvery\s+\d/i,
    meaning:
      "Come l’EMOM ma ogni 2, 3 o più minuti: più lavoro e più recupero per giro.",
  },
  {
    term: "AMRAP",
    pattern: /\bAMRAP\b/i,
    meaning:
      "As Many Rounds/Reps As Possible: più giri o ripetizioni possibili nel tempo indicato, con buona tecnica.",
  },
  {
    term: "For time",
    pattern: /\bfor time\b/i,
    meaning: "Completa il lavoro nel minor tempo possibile e annota il tempo.",
  },
  {
    term: "Chipper",
    pattern: /\bchipper\b/i,
    meaning:
      "Una lista lunga di esercizi da completare di fila, una volta sola, nel minor tempo possibile.",
  },
  {
    term: "Superset",
    pattern: /\bsuperset\b/i,
    meaning:
      "Due esercizi uno dopo l’altro senza pausa; il recupero si fa dopo la coppia.",
  },
  {
    term: "Circuito",
    pattern: /\bcircuit/i,
    meaning:
      "Una serie di esercizi da fare in sequenza; finito il giro si recupera e si riparte.",
  },
  {
    term: "Top set e back-off",
    pattern: /\btop set\b|\bback-?off\b/i,
    meaning:
      "Il top set è la serie più pesante; le back-off sono le serie successive con carico ridotto (es. −10%).",
  },
  {
    term: "Wave loading",
    pattern: /\bwave\b|\bonda\b|\bonde\b/i,
    meaning:
      "Serie a ondate: ripetizioni che scendono (es. 3-2-1) con carico che sale, poi si ripete l’onda un po’ più pesante.",
  },
  {
    term: "Cluster",
    pattern: /\bcluster\b/i,
    meaning:
      "Una serie spezzata in mini-blocchi (es. 2+2+1) con 10–20 secondi di pausa tra uno e l’altro.",
  },
  {
    term: "Rest-pause",
    pattern: /\brest[- ]?pause\b|\+\s?RP\b/i,
    meaning:
      "Serie quasi al cedimento, 10–15 secondi di pausa, poi altre ripetizioni con lo stesso carico.",
  },
  {
    term: "Myo-reps",
    pattern: /\bmyo[- ]?reps?\b/i,
    meaning:
      "Una serie di attivazione, poi mini-serie da poche ripetizioni con pause brevissime (5 respiri).",
  },
  {
    term: "Drop set",
    pattern: /\bdrop[- ]?set\b/i,
    meaning:
      "Finita la serie, riduci subito il carico (circa 20–25%) e continui senza pausa.",
  },
  {
    term: "Ladder",
    pattern: /\bladder\b/i,
    meaning:
      "Scala di ripetizioni crescenti (es. 1-2-3), poi si riparte da capo.",
  },
  {
    term: "Tempo (es. 3-1-1)",
    pattern: /\btempo\s+\d-\d-\d/i,
    meaning:
      "Secondi di ogni fase: discesa, pausa, salita (3-1-1 = 3 s a scendere, 1 s fermo, 1 s a salire).",
  },
  {
    term: "Isometria",
    pattern: /\bisometri/i,
    meaning: "Tenuta ferma in una posizione per il tempo indicato.",
  },
  {
    term: "Zone Z1–Z5",
    pattern: /\bZ[1-5]\b/,
    meaning:
      "Zone di intensità della corsa: Z1–Z2 facile e conversazionale, Z3 medio, Z4 soglia, Z5 molto intenso.",
  },
  {
    term: "Easy",
    pattern: /\beasy\b/i,
    meaning:
      "Corsa facile, in cui riesci a parlare: costruisce la base aerobica.",
  },
  {
    term: "Soglia",
    pattern: /\bsoglia\b|\bthreshold\b/i,
    meaning:
      "Ritmo «comodamente duro» che potresti tenere circa un’ora in gara.",
  },
  {
    term: "RP (ritmo gara)",
    pattern: /(?<!\+\s?)\bRP\b|\britmo gara\b/i,
    meaning: "Il ritmo che vuoi tenere in gara.",
  },
  {
    term: "P3K, P5K, P10K",
    pattern: /\bP\d{1,2}K\b|\bP\d{1,2}\s*[+−–-]\s*\d/,
    meaning:
      "Il tuo ritmo al km sulla distanza indicata (P3K = sui 3 km), usato come riferimento per gli altri ritmi.",
  },
  {
    term: "Float",
    pattern: /\bfloat\b/i,
    meaning: "Tratto più lento dentro una corsa a ritmo, senza fermarti.",
  },
  {
    term: "Strides / allunghi",
    pattern: /\bstrides?\b|\ballungh/i,
    meaning: "Brevi accelerazioni rilassate di 15–20 secondi, non uno sprint.",
  },
  {
    term: "Density",
    pattern: /\bdensity\b|\bdensità\b/i,
    meaning: "Più lavoro possibile in un tempo fisso, mantenendo la qualità.",
  },
  {
    term: "Finisher",
    pattern: /\bfinisher\b/i,
    meaning: "Breve blocco intenso a fine allenamento.",
  },
];

function planTexts(
  program: WorkoutProgram | undefined,
  intro: string | undefined,
  sessions: WorkoutSession[],
) {
  const texts = [
    program?.guidance ?? "",
    intro ?? "",
    ...(program?.paceZones ?? []).map((z) => `${z.name} ${z.pace}`),
  ];
  for (const s of sessions) {
    texts.push(s.name, s.guidance ?? "", s.preparation ?? "", s.cooldown ?? "");
    for (const e of s.exercises)
      texts.push(
        e.name,
        e.reps,
        e.notes,
        e.group ?? "",
        e.levels ? `${e.levels.base} ${e.levels.advanced}` : "",
      );
    for (const w of s.warmup ?? []) texts.push(w.name, w.reps, w.notes);
  }
  return texts.join("\n");
}

/** The terms used in a plan, in the order of the legend. */
export function planGlossary(
  program: WorkoutProgram | undefined,
  intro: string | undefined,
  sessions: WorkoutSession[],
): GlossaryTerm[] {
  const text = planTexts(program, intro, sessions);
  return terms
    .filter((t) => t.pattern.test(text))
    .map(({ term, meaning }) => ({ term, meaning }));
}
