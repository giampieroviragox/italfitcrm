"use client";

import { useRef, useState, type ReactNode } from "react";
import { Plus, X } from "lucide-react";
import { PageHeading } from "@/components/page-heading";
import { Button } from "@/components/ui/button";
import { SelectControl } from "@/components/ui/select-control";
import { priceInCents } from "./lesson-billing";
import { lessonVenues, type LessonVenue } from "./lesson-wallet";
import { ConfirmDialog } from "./confirm-dialog";
import {
  priceChanges,
  priceListOf,
  withPriceList,
  type LessonRate,
  type ListedPack,
  type PriceList,
} from "./price-list";
import { updateCrm, useCrm } from "./store";
import { canonical } from "./sync";
import { Field, FormError, LocalNotice, control } from "./ui";
import { useUnsavedChanges } from "./use-unsaved-changes";

const venues = Object.keys(lessonVenues) as LessonVenue[];
const durations = [30, 45, 60, 75, 90, 120];
/** Rows always shown, one per number of people. */
const people = 8;

const asText = (value: number | null) =>
  value === null
    ? ""
    : (value / 100).toFixed(value % 100 ? 2 : 0).replace(".", ",");

/**
 * An amount in euro. What is typed stays as it is («45,» or «45,50»); a value
 * that changes from outside replaces it.
 */
function EuroInput({
  value,
  onChange,
  className = control,
  ...props
}: {
  value: number | null;
  onChange: (value: number | null) => void;
} & Omit<React.ComponentProps<"input">, "value" | "onChange">) {
  // What was typed, and the value the field had at that moment.
  const [typed, setTyped] = useState({ text: asText(value), over: value });
  const kept =
    typed.over === value || (priceInCents(typed.text) ?? null) === value;
  return (
    <input
      {...props}
      className={className}
      inputMode="decimal"
      autoComplete="off"
      pattern="[0-9]{1,6}([.,][0-9]{0,2})?"
      title="Scrivi un importo, per esempio 45 oppure 45,50"
      value={kept ? typed.text : asText(value)}
      onChange={(e) => {
        setTyped({ text: e.target.value, over: value });
        const next = priceInCents(e.target.value);
        if (next !== null) onChange(next ?? null);
      }}
    />
  );
}

function Section({
  title,
  description,
  children,
}: {
  title: string;
  description: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="space-y-4">
      <div className="max-w-2xl">
        <h2 className="text-lg font-semibold">{title}</h2>
        <p className="text-sm text-muted-foreground">{description}</p>
      </div>
      {children}
    </section>
  );
}

const durationLabel = (minutes: number | null) =>
  minutes === null ? "Ogni durata" : `${minutes} min`;

/** Prices per person of one venue: a row per number of people. */
function VenueRates({
  venue,
  rates,
  onChange,
}: {
  venue: LessonVenue;
  rates: LessonRate[];
  onChange: (rates: LessonRate[]) => void;
}) {
  const rows = Math.max(people, ...rates.map((r) => r.prices.length));
  const free = [...durations, null].filter(
    (minutes) => !rates.some((r) => r.minutes === minutes),
  );
  const setPrice = (rate: LessonRate, row: number, price: number | null) =>
    onChange(
      rates.map((r) =>
        r === rate
          ? {
              ...r,
              prices: Array.from(
                { length: Math.max(rows, r.prices.length) },
                (_, i) => (i === row ? price : (r.prices[i] ?? null)),
              ),
            }
          : r,
      ),
    );
  const add = (value: string) => {
    const minutes = value === "any" ? null : Number(value);
    onChange(
      [
        ...rates,
        { minutes, prices: Array.from({ length: people }, () => null) },
      ].toSorted((a, b) => (a.minutes ?? Infinity) - (b.minutes ?? Infinity)),
    );
  };
  return (
    <div className="min-w-0 rounded-2xl border bg-card p-4 sm:p-5">
      <div className="flex items-center justify-between gap-3">
        <h3 className="min-w-0 text-base font-semibold">
          {lessonVenues[venue]}
        </h3>
        {free.length > 0 && (
          <SelectControl
            className={`${control} w-44 shrink-0 sm:w-40`}
            aria-label={`Aggiungi una durata a ${lessonVenues[venue]}`}
            value=""
            onChange={(e) => e.target.value && add(e.target.value)}
          >
            <option value="">Aggiungi durata</option>
            {free.map((minutes) => (
              <option key={minutes ?? "any"} value={minutes ?? "any"}>
                {durationLabel(minutes)}
              </option>
            ))}
          </SelectControl>
        )}
      </div>
      {rates.length ? (
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-muted-foreground">
                <th scope="col" className="py-2 pr-3 font-normal">
                  Presenti
                </th>
                {rates.map((rate) => (
                  <th
                    key={rate.minutes ?? "any"}
                    scope="col"
                    className="min-w-28 py-2 pl-2 font-normal"
                  >
                    <span className="flex items-center justify-between gap-1">
                      {durationLabel(rate.minutes)} · €
                      <button
                        type="button"
                        className="grid size-7 place-items-center rounded-md hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-primary"
                        aria-label={`Togli la durata ${durationLabel(rate.minutes)} da ${lessonVenues[venue]}`}
                        onClick={() =>
                          onChange(rates.filter((r) => r !== rate))
                        }
                      >
                        <X className="size-3.5" />
                      </button>
                    </span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {Array.from({ length: rows }, (_, row) => (
                <tr key={row}>
                  <th
                    scope="row"
                    className="py-1 pr-3 text-left font-medium whitespace-nowrap"
                  >
                    {row + 1} {row ? "persone" : "persona"}
                  </th>
                  {rates.map((rate) => (
                    <td key={rate.minutes ?? "any"} className="py-1 pl-2">
                      <EuroInput
                        aria-label={`${lessonVenues[venue]}, ${durationLabel(rate.minutes)}, ${row + 1} ${row ? "persone" : "persona"}: euro a persona`}
                        placeholder="Da decidere"
                        value={rate.prices[row] ?? null}
                        onChange={(price) => setPrice(rate, row, price)}
                      />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="mt-3 text-sm text-muted-foreground">
          Nessuna tariffa: il prezzo si scrive su ogni lezione.
        </p>
      )}
    </div>
  );
}

function PackRow({
  pack,
  onChange,
  onRemove,
}: {
  pack: ListedPack;
  onChange: (pack: ListedPack) => void;
  onRemove: () => void;
}) {
  const perUnit = pack.unit === "minutes" ? 60 : 1;
  return (
    <li className="space-y-3 rounded-2xl border bg-card p-4 sm:p-5">
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <Field label="Nome">
            <input
              required
              maxLength={100}
              className={control}
              value={pack.name}
              onChange={(e) => onChange({ ...pack, name: e.target.value })}
            />
          </Field>
        </div>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          className="text-muted-foreground mt-6.5"
          aria-label={`Togli ${pack.name || "il pacchetto"} dal listino`}
          onClick={onRemove}
        >
          Togli
        </Button>
      </div>
      <div className="grid grid-cols-2 items-start gap-3 lg:grid-cols-4">
        <Field label="Sede">
          <SelectControl
            className={control}
            value={pack.venue ?? ""}
            onChange={(e) => {
              const next = { ...pack };
              delete next.venue;
              const venue = venues.find((v) => v === e.target.value);
              onChange(venue ? { ...next, venue } : next);
            }}
          >
            <option value="">Tutte le sedi</option>
            {venues.map((v) => (
              <option key={v} value={v}>
                {lessonVenues[v]}
              </option>
            ))}
          </SelectControl>
        </Field>
        <Field label="Si conta in">
          <SelectControl
            className={control}
            value={pack.unit}
            onChange={(e) => {
              const unit = e.target.value === "lessons" ? "lessons" : "minutes";
              const amount = Math.max(1, Math.round(pack.quantity / perUnit));
              onChange({
                ...pack,
                unit,
                quantity: amount * (unit === "minutes" ? 60 : 1),
              });
            }}
          >
            <option value="minutes">Ore</option>
            <option value="lessons">Lezioni</option>
          </SelectControl>
        </Field>
        <Field label={pack.unit === "minutes" ? "Ore in tutto" : "Lezioni"}>
          <input
            key={pack.unit}
            required
            type="number"
            min={pack.unit === "minutes" ? 0.25 : 1}
            step={pack.unit === "minutes" ? 0.25 : 1}
            max={1000}
            className={control}
            defaultValue={pack.quantity / perUnit}
            onChange={(e) => {
              const quantity = Math.round(Number(e.target.value) * perUnit);
              if (quantity > 0) onChange({ ...pack, quantity });
            }}
          />
        </Field>
        <Field label="Prezzo (€)">
          <EuroInput
            required
            // A new pack starts at 0: shown empty, so it has to be filled in.
            value={pack.price || null}
            onChange={(price) => price !== null && onChange({ ...pack, price })}
          />
        </Field>
      </div>
    </li>
  );
}

/** Prices of lessons on site and packs, in one page with one save. */
export function PriceListWorkspace() {
  const saved = priceListOf(useCrm());
  // The list being edited, with the one it started from.
  const [draft, setDraft] = useState<{ from: PriceList; list: PriceList }>();
  const [round, setRound] = useState(0);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  const [pending, setPending] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const lock = useRef(false);
  const list = draft?.list ?? saved;
  const dirty = Boolean(
    draft && canonical(draft.list) !== canonical(draft.from),
  );
  const edit = (next: PriceList) => {
    setDone(false);
    setDraft({ from: draft?.from ?? saved, list: next });
  };
  const reset = () => {
    setDraft(undefined);
    setError("");
    // New inputs, so nothing typed is left behind.
    setRound((n) => n + 1);
  };
  useUnsavedChanges(dirty, reset);
  const save = async () => {
    if (lock.current || !draft) return;
    lock.current = true;
    setPending(true);
    setError("");
    try {
      await updateCrm((state) => {
        if (canonical(priceListOf(state)) !== canonical(draft.from))
          throw new Error(
            "Il listino è stato modificato da un’altra persona. Annulla e riprova.",
          );
        return withPriceList(state, draft.list);
      });
      reset();
      setDone(true);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      lock.current = false;
      setPending(false);
      setConfirming(false);
    }
  };
  return (
    <>
      <PageHeading
        title="Listini"
        description="I prezzi delle lezioni in sede e dei pacchetti. Le modifiche valgono da quel momento in poi: lezioni già fatte e pacchetti già assegnati non cambiano."
      />
      <LocalNotice />
      <form
        key={round}
        onSubmit={(e) => {
          e.preventDefault();
          setConfirming(true);
        }}
      >
        <fieldset disabled={pending} className="min-w-0 space-y-10">
          <legend className="sr-only">Listini</legend>
          <Section
            title="Lezioni in sede"
            description="Prezzo a persona, in base a quanti partecipano. 1 persona è la lezione individuale; da 2 in su vale sia per i gruppi del calendario sia per chi porta un’amica alla sua individuale. Dove lasci vuoto, il prezzo si scrive sulla lezione."
          >
            <div className="grid items-start gap-4 lg:grid-cols-2">
              {venues.map((venue) => (
                <VenueRates
                  key={venue}
                  venue={venue}
                  rates={list.lessons[venue]}
                  onChange={(rates) =>
                    edit({
                      ...list,
                      lessons: { ...list.lessons, [venue]: rates },
                    })
                  }
                />
              ))}
            </div>
          </Section>
          <Section
            title="Pacchetti"
            description="Valgono per le lezioni individuali. Sono quelli che trovi in «Assegna pacchetto» nella scheda dello studente."
          >
            {list.packs.length > 0 && (
              <ul className="space-y-3">
                {list.packs.map((pack) => (
                  <PackRow
                    key={pack.id}
                    pack={pack}
                    onChange={(next) =>
                      edit({
                        ...list,
                        packs: list.packs.map((p) =>
                          p.id === pack.id ? next : p,
                        ),
                      })
                    }
                    onRemove={() =>
                      edit({
                        ...list,
                        packs: list.packs.filter((p) => p.id !== pack.id),
                      })
                    }
                  />
                ))}
              </ul>
            )}
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() =>
                edit({
                  ...list,
                  packs: [
                    ...list.packs,
                    {
                      id: crypto.randomUUID(),
                      name: "",
                      venue: "milano",
                      unit: "minutes",
                      quantity: 600,
                      price: 0,
                    },
                  ],
                })
              }
            >
              <Plus className="size-4" />
              Aggiungi pacchetto
            </Button>
          </Section>
          <div className="sticky bottom-0 z-10 -mx-1 space-y-3 border-t bg-background px-1 py-4">
            <FormError message={error} />
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <Button type="submit" disabled={!dirty}>
                {pending ? "Salvataggio…" : "Salva listini"}
              </Button>
              {dirty && (
                <Button type="button" variant="outline" onClick={reset}>
                  Annulla
                </Button>
              )}
              <p className="text-sm text-muted-foreground" role="status">
                {done && "Listini salvati."}
              </p>
            </div>
          </div>
        </fieldset>
      </form>
      <ConfirmDialog
        open={confirming}
        busy={pending}
        title="Attenzione: stai cambiando i prezzi"
        description="I nuovi prezzi valgono da questo momento per le lezioni che si faranno. Quelle già fatte e i pacchetti già assegnati non cambiano."
        confirmLabel="Sì, cambia i prezzi"
        onCancel={() => setConfirming(false)}
        onConfirm={() => void save()}
      >
        <ul className="mt-4 max-h-60 space-y-1.5 overflow-y-auto rounded-xl border p-3 text-sm tabular-nums">
          {(draft ? priceChanges(draft.from, draft.list) : []).map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      </ConfirmDialog>
    </>
  );
}
