"use client";

import { useId, useState, type FormEvent } from "react";
import { Plus } from "lucide-react";
import { RadioGroup } from "radix-ui";
import { Button } from "@/components/ui/button";
import { DatePicker } from "@/components/ui/date-time-picker";
import { SelectControl } from "@/components/ui/select-control";
import { formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { CrmStudent } from "./model";
import {
  estimatedPaces,
  formatDuration,
  paceLabel,
  parseDuration,
  runDistances,
  studentTestResults,
  type ProgressCommand,
  type RunDistance,
  type TestResult,
} from "./progress-records";
import { runnerPace } from "./run-paces";
import { Field, FormError, control } from "./ui";

const mainDistance = runDistances.find((d) => d.id === "run-5k")!;

/**
 * The student's running paces by distance, as the maxes are for the lifts: the
 * plan shows them next to «P3K», «ritmo 10 km», «RP», «Z2»… A pace or a time
 * is saved as the running test of that distance.
 */
export function PacesPanel({
  data,
  today,
  onCommand,
  staff = false,
}: {
  data: Pick<CrmStudent, "intake"> & { testResults?: TestResult[] };
  today: string;
  /** Returns an error message, or "" when saved. */
  onCommand?: (command: ProgressCommand) => Promise<string>;
  staff?: boolean;
}) {
  const id = useId();
  const [editing, setEditing] = useState(false);
  const [distance, setDistance] = useState<RunDistance>(mainDistance);
  const [mode, setMode] = useState<"pace" | "time">("pace");
  const [value, setValue] = useState("");
  const [date, setDate] = useState(today);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const results = studentTestResults(data);
  const estimate = estimatedPaces(results);
  const rows = runDistances
    .map((d) => ({ ...d, own: runnerPace(results, d.km) }))
    .filter((d) => d.main || d.own?.result);

  const typed = parseDuration(value);
  const seconds =
    typed && Math.round(mode === "pace" ? typed * distance.km : typed);
  const pace = seconds && seconds / distance.km;
  // Slower than a walk or faster than the world record: likely a wrong field.
  const credible = pace !== undefined && pace >= 130 && pace <= 900;

  const open = (next: RunDistance) => {
    setDistance(next);
    setValue("");
    setDate(today);
    setError("");
    setEditing(true);
  };
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!onCommand || pending) return;
    if (!seconds) {
      setError(
        mode === "pace"
          ? "Scrivi il ritmo come minuti:secondi al km, es. 5:10."
          : "Scrivi il tempo come minuti:secondi, es. 26:30 (o ore:minuti:secondi).",
      );
      return;
    }
    if (!credible) {
      setError(
        `${formatDuration(seconds)} su ${distance.label} sono ${paceLabel(pace!)}: controlla se hai scritto il ritmo o il tempo totale.`,
      );
      return;
    }
    setPending(true);
    setError("");
    try {
      const failure = await onCommand({
        action: "addTest",
        record: { test: distance.id, date, value: seconds },
      });
      if (failure) setError(failure);
      else setEditing(false);
    } finally {
      setPending(false);
    }
  };
  const touch = cn(!staff && "max-sm:h-11");

  return (
    <section aria-labelledby={`${id}-title`} className="min-w-0 space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="max-w-xl">
          <h2 id={`${id}-title`} className="text-xl font-bold tracking-tight">
            Ritmi di corsa
          </h2>
          <p className="text-sm text-muted-foreground">
            {staff
              ? "Nel piano dello studente compaiono tra parentesi accanto alle indicazioni di passo."
              : "Inserisci i tuoi ritmi: nel piano li trovi tra parentesi accanto alle indicazioni di passo."}
          </p>
        </div>
        {onCommand && !editing && (
          <Button
            size="sm"
            className={touch}
            onClick={() => open(mainDistance)}
          >
            <Plus className="size-4" /> Nuovo ritmo
          </Button>
        )}
      </div>
      {editing && (
        <form
          onSubmit={submit}
          className="space-y-3 rounded-2xl border bg-card p-4"
          aria-busy={pending}
        >
          <FormError message={error} />
          <fieldset disabled={pending} className="space-y-3">
            <Field label="Distanza">
              <SelectControl
                value={distance.id}
                onChange={(e) => {
                  const next = runDistances.find(
                    (d) => d.id === e.target.value,
                  );
                  if (next) setDistance(next);
                }}
                className="h-11 text-base sm:text-sm"
                contentClassName={staff ? undefined : "student-area"}
              >
                {runDistances.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.label}
                  </option>
                ))}
              </SelectControl>
            </Field>
            <RadioGroup.Root
              aria-label="Che cosa inserisci"
              value={mode}
              onValueChange={(next) => {
                setMode(next === "time" ? "time" : "pace");
                setValue("");
                setError("");
              }}
              className="grid grid-cols-2 gap-2"
            >
              {(
                [
                  ["pace", "Ritmo al km"],
                  ["time", "Tempo totale"],
                ] as const
              ).map(([key, label]) => (
                <RadioGroup.Item
                  key={key}
                  value={key}
                  className="h-11 rounded-xl border text-sm font-semibold transition-colors hover:bg-muted focus-visible:outline-2 focus-visible:outline-primary data-[state=checked]:border-foreground data-[state=checked]:bg-muted"
                >
                  {label}
                </RadioGroup.Item>
              ))}
            </RadioGroup.Root>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field
                label={mode === "pace" ? "Min:sec al km" : "Tempo (min:sec)"}
                hint={
                  seconds && credible
                    ? mode === "pace"
                      ? `${distance.label} in ${formatDuration(seconds)}`
                      : `Ritmo ${paceLabel(pace!)}`
                    : undefined
                }
              >
                <input
                  required
                  // The phone's number pad has no colon: a dot works too.
                  inputMode="decimal"
                  autoComplete="off"
                  placeholder={mode === "pace" ? "es. 5:10" : "es. 26:30"}
                  maxLength={8}
                  className={`${control} h-11 text-base tabular-nums sm:text-sm`}
                  value={value}
                  onChange={(e) =>
                    setValue(e.target.value.replace(/[^\d.,:]/g, ""))
                  }
                />
              </Field>
              <Field label="Data">
                <DatePicker
                  required
                  max={today}
                  value={date}
                  onChange={setDate}
                  className="h-11"
                />
              </Field>
            </div>
            <div className="flex gap-2">
              <Button type="submit" size="sm" className={touch}>
                {pending ? "Salvataggio…" : "Salva ritmo"}
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className={touch}
                onClick={() => {
                  setEditing(false);
                  setError("");
                }}
              >
                Annulla
              </Button>
            </div>
          </fieldset>
        </form>
      )}
      <ul className="divide-y rounded-2xl border bg-card">
        {rows.map(({ own, ...d }) => (
          <li
            key={d.id}
            className="flex min-h-14 items-center justify-between gap-3 px-4 py-2.5"
          >
            <div className="min-w-0">
              <p className="font-semibold">{d.label}</p>
              <p className="text-xs text-muted-foreground tabular-nums">
                {own?.result
                  ? `${formatDuration(own.result.value)} · ${formatDate(own.result.date)}`
                  : own
                    ? "Stimato"
                    : "Da inserire"}
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <span
                className={cn(
                  "tabular-nums",
                  own?.result ? "font-semibold" : "text-muted-foreground",
                )}
              >
                {own ? `${own.result ? "" : "≈ "}${paceLabel(own.pace)}` : "—"}
              </span>
              {onCommand && (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className={touch}
                  aria-label={`${own?.result ? "Aggiorna" : "Inserisci"} il ritmo su ${d.label}`}
                  onClick={() => open(d)}
                >
                  {own?.result ? "Aggiorna" : "Inserisci"}
                </Button>
              )}
            </div>
          </li>
        ))}
      </ul>
      {estimate && (
        <div className="rounded-2xl border bg-card p-4">
          <h3 className="font-semibold">
            {staff ? "Zone stimate" : "Le tue zone stimate"}
          </h3>
          <p className="text-xs text-muted-foreground">
            Da «{estimate.source.test}» del {formatDate(estimate.source.date)} (
            {estimate.source.result}).{" "}
            {staff
              ? "Se il piano ha le sue zone, valgono quelle."
              : "Se il tuo piano ha le sue zone, valgono quelle del coach."}
            {estimate.vo2max !== undefined &&
              ` VO₂max stimato: ${estimate.vo2max.toLocaleString("it-IT")}.`}
          </p>
          <dl className="mt-3 grid gap-x-6 gap-y-1.5 text-sm sm:grid-cols-2">
            {estimate.zones.map((z) => (
              <div
                key={z.name}
                className="flex justify-between gap-3 border-b py-1"
              >
                <dt className="text-muted-foreground">{z.name}</dt>
                <dd className="font-semibold tabular-nums">{z.pace}</dd>
              </div>
            ))}
          </dl>
        </div>
      )}
      <p className="text-xs text-muted-foreground">
        Lo storico dei tempi è in Test.
      </p>
    </section>
  );
}
