import type { WorkoutPlan } from "./fitness-model.ts";
import {
  fitnessTest,
  formatDuration,
  riegel,
  runDistances,
  type TestResult,
} from "./progress-records.ts";

/**
 * Running paces in a plan: «P3K + 60″/km», «passo 10 km», «ritmo mezza» or a
 * zone the plan defines («RP», «Z4», «soglia») get the student's own pace next
 * to them, as percentages get kilograms. The coach's text never changes.
 */

/** The race of a running test: metres and seconds (Cooper is 12 minutes). */
const asRace = (r: TestResult) =>
  r.test === "cooper"
    ? { metres: r.value, seconds: 720 }
    : { metres: fitnessTest(r.test)!.distance!, seconds: r.value };
const runningResults = (results: TestResult[]) =>
  results
    .filter((r) => fitnessTest(r.test)?.group === "Corsa")
    .toSorted(
      (a, b) =>
        b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt),
    );

export interface RunnerPace {
  /** Seconds per km. */
  pace: number;
  /** The student's own result on that distance; missing when estimated. */
  result?: TestResult;
}
/**
 * The student's pace on a distance: their latest time on it, else estimated
 * from the most recent running result (the closest distance of that day).
 */
export function runnerPace(
  results: TestResult[],
  km: number,
): RunnerPace | undefined {
  const running = runningResults(results);
  const own = runDistances.find((d) => Math.abs(d.km - km) < 0.5);
  const result = own && running.find((r) => r.test === own.id);
  if (result) return { pace: result.value / own.km, result };
  const metres = km * 1000;
  const far = (r: TestResult) => Math.abs(Math.log(asRace(r).metres / metres));
  const base = running
    .filter((r) => r.date === running[0]!.date)
    .toSorted((a, b) => far(a) - far(b))[0];
  if (!base) return undefined;
  const race = asRace(base);
  return { pace: riegel(race.seconds, race.metres, metres) / km };
}

// --------------------------------------------------------------- wordings ---
const sec = "(?:″|”|“|\"|''|s(?:ec)?\\b)";
/** «+ 60–90″/km», «−5 s/km», «+45″/+70″», «+ 25″ fino a + 35″». */
const offsetSource = `\\s*([+−–-])\\s*(\\d{1,3})(?:\\s*${sec}?\\s*(?:[–-]|/|fino a)\\s*([+−–-])?\\s*(\\d{1,3}))?\\s*(?:${sec}(?:\\s*/\\s*km)?|/\\s*km)`;
const distance = "(\\d{1,2})\\s?(?:km|K)\\b(?:\\s?TT\\b)?";
/** A pace named by its distance. Groups: P-form, words, to, «10K pace», race. */
const referenceSource = [
  `\\bP\\s?(\\d{1,2})(?:\\s?K\\b|(?=\\s*[+−–-]\\s*\\d{1,3}(?:\\s*[–-]\\s*\\d{1,3})?\\s*${sec}))`,
  `\\b(?:passo|ritmo|pace)\\s+(?:(?:del|dei|sui|sul|di|da|gara|tuo|medio|al|km)\\s+){0,5}${distance}(?:\\s?[–-]\\s?${distance})?`,
  `\\b(\\d{1,2})\\s?K\\s(?:pace|effort|race pace)\\b`,
  `\\b(?:passo|ritmo|pace)\\s+(?:(?:gara|della|di|da)\\s+){0,2}(mezza(?:\\s+maratona)?|maratona)\\b`,
].join("|");

/** Words of the zones a plan can define, and how they appear in a session. */
const zoneWords = [
  {
    key: "gara",
    name: /\bRP\b|\b(?:ritmo|passo) gara\b|\brace pace\b/i,
    use: "\\bRP\\b|\\b(?:ritmo|passo) gara\\b|\\brace pace\\b",
  },
  {
    key: "soglia",
    name: /\bsoglia\b|\bthreshold\b/i,
    // Not «sotto la soglia conversazionale».
    use: "(?<=\\b(?:ritmo|passo|a|in)\\s|@\\s?|\\d\\s?(?:['’′]|min|m|km)\\s)(?:soglia|threshold)\\b",
  },
  {
    key: "interval",
    name: /\binterval/i,
    use: "\\b(?:ritmo|passo) interval(?:li|s)?\\b|\\binterval(?=\\s*\\+\\s*\\d)",
  },
  { key: "speed", name: /\bspeed\b/i, use: "\\b(?:ritmo|passo) speed\\b" },
  { key: "easy", name: /\beasy\b/i, use: "\\beasy\\b" },
] as const;
const zoneUse = zoneWords.map((z) => z.use).join("|");
const numberedZone = "\\bZ([1-7])(?:\\s?[–/-]\\s?Z([1-7]))?";

interface Offsets {
  low: number;
  high: number;
}
function readOffsets(groups: (string | undefined)[]): Offsets | undefined {
  const [sign, first, sign2, second] = groups;
  if (!first) return undefined;
  const of = (s: string | undefined, n: string) =>
    (s === "+" ? 1 : -1) * Number(n);
  const a = of(sign, first);
  const b = second ? of(sign2 ?? sign, second) : a;
  return { low: Math.min(a, b), high: Math.max(a, b) };
}
interface Reference {
  km: number;
  toKm?: number;
}
function readReference(groups: (string | undefined)[]): Reference | undefined {
  const [p, words, to, effort, race] = groups;
  const km = race
    ? /^mezza/i.test(race)
      ? 21.0975
      : 42.195
    : Number(p ?? words ?? effort ?? 0);
  const exact = (n: number) => (n === 21 ? 21.0975 : n === 42 ? 42.195 : n);
  if (!(km >= 1 && km <= 43)) return undefined;
  return { km: exact(km), ...(to ? { toKm: exact(Number(to)) } : {}) };
}
const kmKey = (km: number) => `km:${Math.round(km)}`;

export interface PlanZone {
  name: string;
  /** As the coach wrote it. */
  pace: string;
  keys: string[];
  /** Relative to the student's pace on a distance… */
  reference?: Reference & { offsets?: Offsets };
  /** …or already a pace: «5:15–5:35/km». */
  fixed?: string;
}

const fixedPace =
  /\d{1,2}[:'’′]\d{2}["”″]?(?:\s*[–-]\s*\d{1,2}[:'’′]\d{2}["”″]?)?/;
function zoneKeys(name: string) {
  const keys: string[] = [...name.matchAll(/\bZ([1-7])\b/g)].map(
    (m) => `z${m[1]}`,
  );
  for (const z of zoneWords) if (z.name.test(name)) keys.push(z.key);
  const named = new RegExp(referenceSource, "i").exec(name);
  const reference = named && readReference(named.slice(1));
  if (reference && !reference.toKm) keys.push(kmKey(reference.km));
  return keys;
}
function readZone(
  name: string,
  text: string,
  base?: number,
): PlanZone | undefined {
  const keys = zoneKeys(name);
  if (!keys.length) return undefined;
  const zone = { name: name.trim(), pace: text.trim(), keys };
  const match = new RegExp(
    `(?:${referenceSource})(?:${offsetSource})?`,
    "i",
  ).exec(text);
  const reference = match && readReference(match.slice(1, 6));
  if (match && reference) {
    // Zone fields may leave the unit out: «P3K + 60».
    const bare = /^\s*([+−–-])\s*(\d{1,3})(?:\s*[–-]\s*(\d{1,3}))?\s*$/.exec(
      text.slice(match.index + match[0].length),
    );
    const offsets =
      readOffsets(match.slice(6)) ??
      (bare && readOffsets([bare[1], bare[2], undefined, bare[3]]));
    return {
      ...zone,
      reference: { ...reference, ...(offsets ? { offsets } : {}) },
    };
  }
  const written = fixedPace.exec(text);
  if (written)
    return {
      ...zone,
      fixed: `${written[0]
        .replace(/['’′]/g, ":")
        .replace(/["”″]/g, "")
        .replace(/\s*[–-]\s*/, "–")}/km`,
    };
  const relative = new RegExp(`^${offsetSource}(?!\\s*o più)`, "i").exec(text);
  const offsets = relative && readOffsets(relative.slice(1));
  return base && offsets
    ? { ...zone, reference: { km: base, offsets } }
    : undefined;
}

/**
 * The pace zones of a plan: those of the program and those written in the
 * introduction of a guided block («Z2: +45″/+70″» under «dal 2 km TT»).
 */
export function planZones(
  plan: Pick<WorkoutPlan, "program" | "intro">,
): PlanZone[] {
  const zones = (plan.program?.paceZones ?? []).flatMap(
    (z) => readZone(z.name, z.pace) ?? { ...z, keys: [] },
  );
  const written = new Map<string, PlanZone>();
  let base: number | undefined;
  for (const line of (plan.intro ?? "").split("\n")) {
    // Percentages of the ergometers follow their own test.
    if (/^\s*ERG\b/.test(line)) base = undefined;
    for (const part of line.split("·")) {
      const trial = /(\d{1,2})\s?km(?:\s?TT\b|\s*\+)/i.exec(part);
      if (trial) base = Number(trial[1]);
      const m = /^\s*([^:(]{1,40}(?:\([^)]{1,40}\))?)\s*:(?!\d)\s*(.+)$/.exec(
        part,
      );
      const zone = m && readZone(m[1]!, m[2]!, base);
      // Defined twice (legend and list): the last one is the list.
      // A block is the same for everyone: a pace written there is an example.
      if (zone?.reference) {
        written.delete(zone.keys[0]!);
        written.set(zone.keys[0]!, zone);
      }
    }
  }
  const known = new Set(zones.flatMap((z) => z.keys));
  return [
    ...zones,
    ...[...written.values()].filter((z) => !z.keys.some((k) => known.has(k))),
  ];
}

// ------------------------------------------------------------ annotations ---
const range = (values: number[]) => {
  const [low, high] = [Math.min(...values), Math.max(...values)].map(
    formatDuration,
  );
  return `${low === high ? low : `${low}–${high}`}/km`;
};

/** Ergometers, stations, walks: a running pace means nothing there. */
const notRunning =
  /ski|\brow|vogator|\berg\b|bike|bici|cyclette|ellittic|nuot|\bcal\b|sled|sandbag|burpee|farmer|carry|affond|lunge|wall ?ball|cammin/i;
const running = /cors[ae]|\brun|jog/i;

export interface PlanPaces {
  zones: (PlanZone & { own?: string })[];
  /** The text with the student's paces; `missing` when none is recorded. */
  annotate: (
    text: string,
    about?: string,
  ) => { text: string; missing?: string };
}

/** What a student sees of a plan's paces, from their running results. */
export function planPaces(
  plan: Pick<WorkoutPlan, "program" | "intro">,
  results: TestResult[] = [],
): PlanPaces {
  const zones = planZones(plan);
  const byKey = new Map<string, PlanZone>();
  for (const zone of zones)
    for (const key of zone.keys) if (!byKey.has(key)) byKey.set(key, zone);

  type Pace = { values: number[] } | { fixed: string } | { asks: number };
  const ofReference = (
    { km, toKm }: Reference,
    offsets: Offsets | undefined,
  ): Pace => {
    const from = runnerPace(results, km);
    const to = toKm ? runnerPace(results, toKm) : from;
    if (!from || !to) return { asks: km };
    const { low, high } = offsets ?? { low: 0, high: 0 };
    return { values: [from.pace + low, to.pace + high] };
  };
  const ofZone = (
    zone: PlanZone,
    extra: Offsets | undefined,
  ): Pace | undefined => {
    if (zone.fixed) return extra ? undefined : { fixed: zone.fixed };
    if (!zone.reference) return undefined;
    const own = zone.reference.offsets;
    // «RP + 10–15 s/km» right where RP is defined so is the definition.
    const same = own && extra?.low === own.low && extra.high === own.high;
    const { low, high } = (!same && extra) || { low: 0, high: 0 };
    return ofReference(zone.reference, {
      low: (own?.low ?? 0) + low,
      high: (own?.high ?? 0) + high,
    });
  };

  const pattern = new RegExp(
    `(?:${referenceSource}|${numberedZone}|(${zoneUse}))(?:${offsetSource})?`,
    "gi",
  );
  const label = (pace: Pace) =>
    "fixed" in pace
      ? pace.fixed
      : "values" in pace
        ? range(pace.values)
        : undefined;

  const annotate: PlanPaces["annotate"] = (text, about = "") => {
    if (!text || (notRunning.test(about) && !running.test(about)))
      return { text };
    const shown = new Set<string>();
    let missing: string | undefined;
    const annotated = text.replace(pattern, (match, ...args) => {
      const groups = args.slice(0, 12) as (string | undefined)[];
      const offset = args[12] as number;
      const after = text.slice(offset + match.length);
      // The coach already wrote the pace: «ritmo 10 km: 4:58–5:05».
      if (/^\s*[:=(]*\s*(?:circa|≈|~)?\s*\d{1,2}\s?[:'’′]\s?\d{2}/.test(after))
        return match;
      const before = text.slice(0, offset);
      const clause =
        before.split(/[·+,;(\n→]/).at(-1)! + after.split(/[·+,;)\n→]/)[0]!;
      if (notRunning.test(clause) && !running.test(clause)) return match;
      const extra = readOffsets(groups.slice(8));
      // «RP – 90″ di recupero»: a dash, not a faster pace.
      if (extra && extra.low < -45) return match;
      const reference = readReference(groups.slice(0, 5));
      let pace: Pace | undefined;
      if (reference) {
        const own = byKey.get(kmKey(reference.km));
        pace =
          own && !reference.toKm && !extra && own.fixed
            ? ofZone(own, undefined)
            : ofReference(reference, extra);
      } else if (groups[5]) {
        const found = [groups[5], groups[6]].flatMap((n) =>
          n ? [byKey.get(`z${n}`)] : [],
        );
        const paces = found.map((z) => z && ofZone(z, extra));
        pace =
          paces.length === 2
            ? paces[0] &&
              "values" in paces[0] &&
              paces[1] &&
              "values" in paces[1]
              ? { values: [...paces[0].values, ...paces[1].values] }
              : paces.find((p) => p && "asks" in p)
            : paces[0];
      } else {
        const key = zoneWords.find((z) => z.name.test(groups[7]!))?.key;
        const zone = key && byKey.get(key);
        pace = zone ? ofZone(zone, extra) : undefined;
      }
      if (!pace) return match;
      const value = label(pace);
      if (!value) {
        if ("asks" in pace) missing ??= distanceLabel(pace.asks);
        return match;
      }
      // Once per text: «10′ Z2 → 10′ Z3 → 5′ Z2» stays readable.
      if (shown.has(value)) return match;
      shown.add(value);
      const open = before.split("(").length > before.split(")").length;
      // No line break between the sign and the pace.
      const near = `≈\u00a0${value}`;
      return open ? `${match} ${near}` : `${match} (${near})`;
    });
    return { text: annotated, ...(missing ? { missing } : {}) };
  };

  return {
    zones: zones.map((zone) => {
      const pace = ofZone(zone, undefined);
      // A pace the coach already wrote needs no translation.
      const own = pace && !("fixed" in pace) ? label(pace) : undefined;
      return { ...zone, ...(own ? { own } : {}) };
    }),
    annotate,
  };
}

const distanceLabel = (km: number) =>
  runDistances.find((d) => Math.abs(d.km - km) < 0.5)?.label ?? `${km} km`;
