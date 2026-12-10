import { addDays, romeLocal } from "./fitness-logic.ts";
import {
  availabilityCapacity,
  changeAvailability,
  type AvailabilitySlot,
} from "./availability.ts";
import { periodFromFields, selectionForPeriod } from "./availability-time.ts";
import { trainingVenues } from "./training-venues.ts";

/** A weekly series is stored as single periods: each one stays editable on its own. */
export const maxWeeklyRepeats = 53;
export type SeriesScope = "one" | "following";

const dayMs = 86_400_000;
const daysBetween = (from: string, to: string) =>
  Math.round(
    (Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / dayMs,
  );

/** The same weekday from `date` to `until`, both included. */
export function weeklyDates(date: string, until: string): string[] {
  if (until < date)
    throw new Error(
      "La data di fine ripetizione viene prima del primo giorno.",
    );
  const dates: string[] = [];
  for (let day = date; day <= until; day = addDays(day, 7)) dates.push(day);
  if (dates.length > maxWeeklyRepeats)
    throw new Error("Puoi ripetere una fascia al massimo per un anno.");
  return dates;
}

/** Same Rome wall-clock time on every week, also across daylight saving changes. */
export function repeatWeekly(
  period: AvailabilitySlot,
  until: string,
): AvailabilitySlot[] {
  const { date, start, end } = selectionForPeriod(period);
  return weeklyDates(date, until).map((day) =>
    periodFromFields(
      day,
      start,
      end,
      availabilityCapacity(period),
      period.venue,
    ),
  );
}

const seriesKey = (slot: AvailabilitySlot) => {
  const { date, start, end } = selectionForPeriod(slot);
  const weekday = new Date(`${date}T12:00:00Z`).getUTCDay();
  return `${weekday}|${start}|${end}|${slot.venue ?? ""}|${availabilityCapacity(slot)}`;
};

/** The period and the later ones on the same weekday, time, venue and capacity. */
export function followingInSeries(
  slots: AvailabilitySlot[],
  slot: AvailabilitySlot,
): AvailabilitySlot[] {
  const key = seriesKey(slot);
  return slots.filter(
    (item) =>
      Date.parse(item.start) >= Date.parse(slot.start) &&
      seriesKey(item) === key,
  );
}

/** Adds every free period; the ones overlapping an existing period are returned apart. */
export function addPeriods(
  slots: AvailabilitySlot[],
  periods: AvailabilitySlot[],
): { slots: AvailabilitySlot[]; skipped: AvailabilitySlot[] } {
  let result = slots;
  const skipped: AvailabilitySlot[] = [];
  for (const period of periods) {
    try {
      result = changeAvailability(result, undefined, period);
    } catch {
      skipped.push(period);
    }
  }
  if (skipped.length === periods.length)
    throw new Error(
      "Questa fascia si sovrappone a una disponibilità esistente.",
    );
  return { slots: result, skipped };
}

const dayLabel = (slot: AvailabilitySlot) =>
  new Intl.DateTimeFormat("it-IT", {
    timeZone: "Europe/Rome",
    day: "numeric",
    month: "short",
  }).format(new Date(slot.start));

/**
 * Updates or removes a period, or the period and the following ones of its
 * series. Moving a series keeps the weekly rhythm: every period shifts by the
 * same number of days and takes the new times, venue and capacity.
 */
export function changeSeries(
  slots: AvailabilitySlot[],
  previous: AvailabilitySlot,
  next: AvailabilitySlot | undefined,
  scope: SeriesScope,
): AvailabilitySlot[] {
  if (scope === "one") return changeAvailability(slots, previous, next);
  const known = (slot: AvailabilitySlot) => JSON.stringify(slot);
  if (!slots.some((slot) => known(slot) === known(previous)))
    throw new Error("La disponibilità è cambiata. Chiudi e riapri il modulo.");
  const series = new Set(followingInSeries(slots, previous).map(known));
  const kept = slots.filter((slot) => !series.has(known(slot)));
  if (!next) return kept;
  const target = selectionForPeriod(next);
  const shift = daysBetween(selectionForPeriod(previous).date, target.date);
  let result = kept;
  for (const slot of slots.filter((item) => series.has(known(item)))) {
    const moved = periodFromFields(
      addDays(selectionForPeriod(slot).date, shift),
      target.start,
      target.end,
      availabilityCapacity(next),
      next.venue,
    );
    try {
      result = changeAvailability(result, undefined, moved);
    } catch {
      throw new Error(
        `La fascia del ${dayLabel(moved)} si sovrappone a una disponibilità esistente.`,
      );
    }
  }
  return result;
}

/** «dal 1 feb», «dall’8 feb», «all’11 gen». */
const elided = (preposition: "dal" | "al", day: string) =>
  /^(8|11)\b/.test(day) ? `${preposition}l’${day}` : `${preposition} ${day}`;

/** Groups periods of the same weekly series for short confirmations. */
export function describeSeries(
  slots: AvailabilitySlot[],
  describe: (slot: AvailabilitySlot) => string,
): string[] {
  const groups = new Map<string, AvailabilitySlot[]>();
  for (const slot of [...slots].sort((a, b) => a.start.localeCompare(b.start)))
    groups.set(seriesKey(slot), [...(groups.get(seriesKey(slot)) ?? []), slot]);
  return [...groups.values()].flatMap((group) => {
    if (group.length < 3) return group.map(describe);
    const first = group[0]!,
      last = group.at(-1)!;
    const weekday = new Intl.DateTimeFormat("it-IT", {
      timeZone: "Europe/Rome",
      weekday: "long",
    }).format(new Date(first.start));
    const capacity = availabilityCapacity(first);
    const venue = first.venue ? ` · ${trainingVenues[first.venue]}` : "";
    const detail = `${romeLocal(first.start).slice(11)}–${selectionForPeriod(first).end}${venue}`;
    return [
      `${group.length} fasce di ${weekday}, ${detail}, ${elided("dal", dayLabel(first))} ${elided("al", dayLabel(last))} · ${capacity} ${capacity === 1 ? "posto" : "posti"}`,
    ];
  });
}
