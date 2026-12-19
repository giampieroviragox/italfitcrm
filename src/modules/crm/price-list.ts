import { z } from "zod";
import type { CrmState } from "./model.ts";
import type { LessonVenue } from "./lesson-wallet.ts";

/**
 * The team's prices for lessons on site: by venue, duration and people, and
 * packs of hours. Amounts are in cents. Lessons already counted and packs
 * already assigned keep the price they were saved with. Coaching online and
 * guided programs are not here: their prices are those of the website.
 */
const cents = z.number().int().min(0).max(10_000_000);
const lessonRate = z.object({
  /** Length of the lesson; null is any length without a rate of its own. */
  minutes: z.number().int().min(15).max(240).nullable(),
  /** Price per person with 1, 2, 3… people; null when the team decides it. */
  prices: z.array(cents.nullable()).min(1).max(20),
});
export type LessonRate = z.infer<typeof lessonRate>;
const lessonRates = z
  .array(lessonRate)
  .max(10)
  .refine(
    (rates) => new Set(rates.map((r) => r.minutes)).size === rates.length,
  );
const listedPack = z.object({
  id: z.string().min(1).max(200),
  name: z.string().trim().min(1).max(100),
  /** Missing: valid in every venue. */
  venue: z.enum(["milano", "monza"]).optional(),
  unit: z.enum(["minutes", "lessons"]),
  quantity: z.number().int().min(1).max(60_000),
  price: cents,
});
export type ListedPack = z.infer<typeof listedPack>;
export const priceList = z.object({
  lessons: z.object({ milano: lessonRates, monza: lessonRates }),
  packs: z
    .array(listedPack)
    .max(50)
    .refine((packs) => new Set(packs.map((p) => p.id)).size === packs.length),
});
export type PriceList = z.infer<typeof priceList>;

const pastPriceList = z.object({
  until: z.iso.datetime({ offset: true }),
  list: priceList,
});
export type PastPriceList = z.infer<typeof pastPriceList>;
export const priceHistory = z.array(pastPriceList).max(200);

/** Used until the team saves its own list. */
export const defaultPriceList: PriceList = {
  lessons: {
    milano: [
      {
        minutes: 60,
        prices: [7000, 5000, 4000, 3500, 3000, 2500, 2500, 2500],
      },
    ],
    monza: [
      {
        minutes: null,
        prices: [4000, 2500, 2000, 1500, 1500, 1500, 1500, null],
      },
    ],
  },
  packs: [
    {
      id: "milano-10-1",
      name: "Milano 1:1 · 10 ore + 1 in regalo",
      venue: "milano",
      unit: "minutes",
      quantity: 660,
      price: 75_000,
    },
  ],
};

type Tiers = Pick<CrmState, "tiers">;
/**
 * There is one list. It is saved on the tier of the lessons, so it reaches
 * the team, the students and the nightly count together with the tiers.
 */
const current = (state: Tiers): PriceList =>
  state.tiers.find((t) => t.priceList)?.priceList ?? defaultPriceList;

/**
 * The prices of a moment, today's when none is given. A change is never
 * retroactive: a lesson held before it keeps the list it was held under, also
 * when it is counted or recorded later.
 */
export function priceListOf(state: Tiers, at?: string): PriceList {
  const past =
    at &&
    state.tiers
      .find((t) => t.priceList)
      ?.priceHistory?.find((p) => Date.parse(at) < Date.parse(p.until));
  return past ? past.list : current(state);
}

export function withPriceList(
  state: CrmState,
  list: PriceList,
  now = new Date(),
): CrmState {
  const holder =
    state.tiers.find((t) => t.priceList) ??
    state.tiers.find((t) => !t.archived && t.entitlements?.lessons) ??
    state.tiers[0];
  if (!holder) throw new Error("Nessun tier su cui salvare il listino.");
  const checked = priceList.safeParse(list);
  if (!checked.success)
    throw new Error("Controlla nomi, quantità e prezzi del listino.");
  return {
    ...state,
    tiers: state.tiers.map((t) =>
      t === holder
        ? {
            ...t,
            priceList: checked.data,
            priceHistory: [
              ...(t.priceHistory ?? []),
              { until: now.toISOString(), list: current(state) },
            ].slice(-200),
          }
        : t,
    ),
  };
}

const euros = (cents: number | null | undefined) =>
  cents === null || cents === undefined
    ? "da decidere"
    : `${(cents / 100).toLocaleString("it-IT", { minimumFractionDigits: cents % 100 ? 2 : 0 })} €`;

/** Every difference between two lists, to be read before confirming it. */
export function priceChanges(before: PriceList, after: PriceList): string[] {
  const lines: string[] = [];
  for (const [venue, label] of [
    ["milano", "Milano"],
    ["monza", "Monza"],
  ] as const) {
    const lengths = new Set(
      [...before.lessons[venue], ...after.lessons[venue]].map((r) => r.minutes),
    );
    for (const minutes of lengths) {
      const rate = (list: PriceList) =>
        list.lessons[venue].find((r) => r.minutes === minutes)?.prices ?? [];
      const [old, next] = [rate(before), rate(after)];
      for (let i = 0; i < Math.max(old.length, next.length); i++)
        if ((old[i] ?? null) !== (next[i] ?? null))
          lines.push(
            `${label}, ${minutes === null ? "ogni durata" : `${minutes} min`}, ${i + 1} ${i ? "persone" : "persona"}: ${euros(old[i])} → ${euros(next[i])}`,
          );
    }
  }
  for (const pack of after.packs) {
    const old = before.packs.find((p) => p.id === pack.id);
    if (!old)
      lines.push(`Nuovo pacchetto «${pack.name}»: ${euros(pack.price)}`);
    else if (old.price !== pack.price)
      lines.push(
        `Pacchetto «${pack.name}»: ${euros(old.price)} → ${euros(pack.price)}`,
      );
    else if (JSON.stringify(old) !== JSON.stringify(pack))
      lines.push(`Pacchetto «${pack.name}»: dati aggiornati`);
  }
  for (const pack of before.packs)
    if (!after.packs.some((p) => p.id === pack.id))
      lines.push(`Pacchetto «${pack.name}» tolto dal listino`);
  return lines;
}

/** Price per person; undefined when the list does not cover the lesson. */
export function lessonPrice(
  list: PriceList,
  venue: LessonVenue,
  participants: number,
  minutes: number,
): number | undefined {
  const rates = list.lessons[venue];
  const rate =
    rates.find((r) => r.minutes === minutes) ??
    rates.find((r) => r.minutes === null);
  return rate?.prices[participants - 1] ?? undefined;
}

/** A pack of the list as it is assigned to a student. */
export const packCredit = ({
  name,
  venue,
  unit,
  quantity,
  price,
}: ListedPack) => ({
  name,
  kind: "package" as const,
  unit,
  quantity,
  price,
  individual: true,
  ...(venue ? { venue } : {}),
});
