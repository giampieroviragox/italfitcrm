"use client";
import { archiveQuestion } from "./archived-records";

import { useId, useState, type FormEvent } from "react";
import { Gauge, Plus, Ruler, Archive } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DatePicker } from "@/components/ui/date-time-picker";
import { SelectControl } from "@/components/ui/select-control";
import { formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { CrmStudent } from "./model";
import {
  bodyMetrics,
  estimatedPaces,
  fitnessTest,
  fitnessTests,
  isQuestionnaireResult,
  studentTestResults,
  measurementSeries,
  parseDuration,
  testHistory,
  testValueLabel,
  type BodyMeasurement,
  type BodyMetric,
  type FitnessTestId,
  type MeasurementInput,
  type ProgressCommand,
  type TestResult,
} from "./progress-records";
import { TrendPlot } from "./trend-chart";
import { Field, FormError, control } from "./ui";

type ProgressData = Pick<CrmStudent, "intake"> & {
  measurements?: BodyMeasurement[];
  testResults?: TestResult[];
};
type Props = {
  data: ProgressData;
  today: string;
  /** Returns an error message, or "" when saved. */
  onCommand?: (command: ProgressCommand) => Promise<string>;
  /** Staff may remove every record; students only their own. */
  staff?: boolean;
};

const decimal = (value: string) => {
  const n = Number(value.replace(",", "."));
  return value.trim() && Number.isFinite(n) ? n : undefined;
};
const number = (value: number) =>
  value.toLocaleString("it-IT", { maximumFractionDigits: 1 });

function useCommand(onCommand: Props["onCommand"]) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const run = async (command: ProgressCommand, after?: () => void) => {
    if (!onCommand || pending) return;
    setPending(true);
    setError("");
    try {
      const failure = await onCommand(command);
      if (failure) setError(failure);
      else after?.();
    } finally {
      setPending(false);
    }
  };
  return { pending, error, setError, run };
}

function Empty({
  icon: Icon,
  title,
  text,
}: {
  icon: typeof Ruler;
  title: string;
  text: string;
}) {
  return (
    <div className="rounded-xl border border-dashed bg-background px-4 py-6 text-center">
      <Icon className="mx-auto mb-2 size-6 text-muted-foreground" aria-hidden />
      <p className="text-sm font-semibold">{title}</p>
      <p className="mx-auto mt-1 max-w-sm text-sm text-muted-foreground">
        {text}
      </p>
    </div>
  );
}

/** Weight and circumferences over time, from the questionnaire onwards. */
export function BodyPanel({ data, today, onCommand, staff = false }: Props) {
  const id = useId();
  const { pending, error, setError, run } = useCommand(onCommand);
  const available = bodyMetrics.filter(
    (m) => measurementSeries(data, m.key).length > 0,
  );
  const [selected, setSelected] = useState<BodyMetric | null>(null);
  const metric =
    bodyMetrics.find((m) => m.key === selected) ??
    available[0] ??
    bodyMetrics[0];
  const points = measurementSeries(data, metric.key);
  const [adding, setAdding] = useState(false);
  const [date, setDate] = useState(today);
  const [values, setValues] = useState<Partial<Record<BodyMetric, string>>>({});
  const entries = (data.measurements ?? []).toSorted(
    (a, b) =>
      b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt),
  );
  const format = (value: number) => `${number(value)} ${metric.unit}`;
  const first = points[0];
  const last = points.at(-1);
  const change =
    first && last && points.length > 1 ? last.value - first.value : 0;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const record: Record<string, number | string> = { date };
    for (const m of bodyMetrics) {
      const raw = values[m.key] ?? "";
      if (!raw.trim()) continue;
      const value = decimal(raw);
      if (value === undefined || value < m.min || value > m.max) {
        setError(
          `${m.label}: inserisci un valore tra ${m.min} e ${m.max} ${m.unit}.`,
        );
        return;
      }
      record[m.key] = value;
    }
    if (Object.keys(record).length === 1) {
      setError("Inserisci almeno una misura.");
      return;
    }
    void run(
      { action: "addMeasurement", record: record as MeasurementInput },
      () => {
        setAdding(false);
        setValues({});
        setDate(today);
      },
    );
  };

  return (
    <section aria-labelledby={`${id}-title`} className="min-w-0 space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id={`${id}-title`} className="text-xl font-bold tracking-tight">
            Peso e misure
          </h2>
          <p className="text-sm text-muted-foreground">
            Peso e circonferenze nel tempo, a partire dal questionario iniziale.
          </p>
        </div>
        {onCommand && !adding && (
          <Button
            size="sm"
            className={cn(!staff && "max-sm:h-11")}
            onClick={() => setAdding(true)}
          >
            <Plus className="size-4" /> Nuove misure
          </Button>
        )}
      </div>
      {adding && (
        <form
          onSubmit={submit}
          className="space-y-3 rounded-2xl border bg-card p-4"
          aria-busy={pending}
        >
          <FormError message={error} />
          <fieldset disabled={pending} className="space-y-3">
            <Field label="Data">
              <DatePicker
                required
                max={today}
                value={date}
                onChange={setDate}
                className="h-11"
              />
            </Field>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {bodyMetrics.map((m) => (
                <Field key={m.key} label={`${m.label} (${m.unit})`}>
                  <input
                    inputMode="decimal"
                    maxLength={6}
                    className={`${control} h-11 text-base tabular-nums sm:text-sm`}
                    value={values[m.key] ?? ""}
                    onChange={(e) =>
                      setValues((v) => ({
                        ...v,
                        [m.key]: e.target.value.replace(/[^\d.,]/g, ""),
                      }))
                    }
                  />
                </Field>
              ))}
            </div>
            <p className="text-xs text-muted-foreground">
              Compila solo le misure che hai preso. Le circonferenze si misurano
              sempre nello stesso punto, la mattina.
            </p>
            <div className="flex gap-2">
              <Button
                type="submit"
                size="sm"
                className={cn(!staff && "max-sm:h-11")}
              >
                {pending ? "Salvataggio…" : "Salva misure"}
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className={cn(!staff && "max-sm:h-11")}
                onClick={() => {
                  setAdding(false);
                  setError("");
                }}
              >
                Annulla
              </Button>
            </div>
          </fieldset>
        </form>
      )}
      {!adding && <FormError message={error} />}
      {available.length ? (
        <>
          <div
            role="group"
            aria-label="Misura da mostrare"
            className="flex flex-wrap gap-1.5"
          >
            {available.map((m) => (
              <button
                key={m.key}
                type="button"
                aria-pressed={m.key === metric.key}
                onClick={() => setSelected(m.key)}
                className="min-h-9 rounded-full border px-3 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-primary aria-pressed:border-foreground aria-pressed:bg-muted aria-pressed:text-foreground"
              >
                {m.label}
              </button>
            ))}
          </div>
          <TrendPlot
            points={points}
            format={format}
            label={`Andamento di ${metric.label.toLowerCase()}`}
            latestLabel={`${metric.label} attuale`}
            columnLabel={metric.label}
            single="Registra nuove misure per vedere l’andamento."
            extra={
              change ? (
                <span className="text-sm tabular-nums">
                  {change > 0 ? "+" : "−"}
                  {format(Math.abs(change))} dal {formatDate(first!.date)}
                </span>
              ) : undefined
            }
          />
        </>
      ) : (
        !adding && (
          <Empty
            icon={Ruler}
            title="Nessuna misura registrata"
            text="Registra peso e circonferenze per vedere come cambiano nel tempo."
          />
        )
      )}
      {entries.length > 0 && (
        <details className="border-t pt-2">
          <summary className="w-fit cursor-pointer rounded-sm py-2 text-sm font-medium focus-visible:outline-2 focus-visible:outline-primary">
            Misure registrate ({entries.length})
          </summary>
          <ul className="space-y-1 text-sm">
            {entries.map((m) => (
              <li
                key={m.id}
                className="flex items-center justify-between gap-3 border-t py-1.5"
              >
                <span className="tabular-nums">
                  {formatDate(m.date)} ·{" "}
                  {bodyMetrics
                    .flatMap((metric) =>
                      m[metric.key] === undefined
                        ? []
                        : [
                            `${metric.label} ${number(m[metric.key]!)} ${metric.unit}`,
                          ],
                    )
                    .join(", ")}
                  {m.recordedBy && (
                    <span className="text-muted-foreground">
                      {" "}
                      · inserito da {m.recordedBy}
                    </span>
                  )}
                </span>
                {onCommand && (staff || !m.recordedBy) && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    disabled={pending}
                    aria-label={`Archivia le misure del ${formatDate(m.date)}`}
                    onClick={() => {
                      if (
                        window.confirm(archiveQuestion("queste misure", staff))
                      )
                        void run({ action: "removeMeasurement", id: m.id });
                    }}
                  >
                    <Archive className="size-4" />
                  </Button>
                )}
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}

/** Predefined tests with the date; running tests give the estimated paces. */
export function TestsPanel({ data, today, onCommand, staff = false }: Props) {
  const id = useId();
  const { pending, error, setError, run } = useCommand(onCommand);
  const [adding, setAdding] = useState(false);
  const [testId, setTestId] = useState<FitnessTestId>(fitnessTests[0].id);
  const [date, setDate] = useState(today);
  const [value, setValue] = useState("");
  const [load, setLoad] = useState("");
  const [notes, setNotes] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const results = studentTestResults(data);
  const history = testHistory(results);
  const paces = estimatedPaces(results);
  const test = fitnessTest(testId)!;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const parsed = test.unit === "time" ? parseDuration(value) : decimal(value);
    if (parsed === undefined || parsed <= 0) {
      setError(
        test.unit === "time"
          ? "Inserisci il tempo come minuti:secondi, es. 12:45 (o ore:minuti:secondi)."
          : `Inserisci ${test.unit === "m" ? "i metri" : "le ripetizioni"}.`,
      );
      return;
    }
    const kg = decimal(load);
    void run(
      {
        action: "addTest",
        record: {
          test: testId,
          date,
          value: parsed,
          ...(kg ? { loadKg: kg } : {}),
          ...(notes.trim() ? { notes: notes.trim() } : {}),
        },
      },
      () => {
        setAdding(false);
        setValue("");
        setLoad("");
        setNotes("");
        setDate(today);
      },
    );
  };

  return (
    <section aria-labelledby={`${id}-title`} className="min-w-0 space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id={`${id}-title`} className="text-xl font-bold tracking-tight">
            Test
          </h2>
          <p className="text-sm text-muted-foreground">
            {staff
              ? "Test registrati dallo studente o dal team: dai test di corsa si calcolano i ritmi."
              : "Registra i test che ti chiede il coach: dai test di corsa calcoliamo i tuoi ritmi."}
          </p>
        </div>
        {onCommand && !adding && (
          <Button
            size="sm"
            className={cn(!staff && "max-sm:h-11")}
            onClick={() => setAdding(true)}
          >
            <Plus className="size-4" /> Nuovo test
          </Button>
        )}
      </div>
      {adding && (
        <form
          onSubmit={submit}
          className="space-y-3 rounded-2xl border bg-card p-4"
          aria-busy={pending}
        >
          <FormError message={error} />
          <fieldset disabled={pending} className="space-y-3">
            <Field label="Test">
              <SelectControl
                value={testId}
                onChange={(e) => {
                  setTestId(e.target.value as FitnessTestId);
                  setValue("");
                }}
                className="h-11 text-base sm:text-sm"
                contentClassName={staff ? undefined : "student-area"}
              >
                {fitnessTests.map((t) => (
                  <option key={t.id} value={t.id}>
                    {`${t.group} · ${t.label}`}
                  </option>
                ))}
              </SelectControl>
            </Field>
            <p className="text-xs text-muted-foreground">{test.description}</p>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field
                label={
                  test.unit === "time"
                    ? "Tempo (min:sec)"
                    : test.unit === "m"
                      ? "Metri"
                      : "Ripetizioni"
                }
              >
                <input
                  required
                  inputMode={test.unit === "time" ? "text" : "decimal"}
                  placeholder={test.unit === "time" ? "es. 12:45" : undefined}
                  maxLength={10}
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
              {test.id === "farmer-carry" && (
                <Field label="Carico per mano (kg)">
                  <input
                    inputMode="decimal"
                    maxLength={6}
                    className={`${control} h-11 text-base tabular-nums sm:text-sm`}
                    value={load}
                    onChange={(e) =>
                      setLoad(e.target.value.replace(/[^\d.,]/g, ""))
                    }
                  />
                </Field>
              )}
            </div>
            <Field label="Note (facoltative)">
              <input
                maxLength={300}
                className={`${control} h-11 text-base sm:text-sm`}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </Field>
            <div className="flex gap-2">
              <Button
                type="submit"
                size="sm"
                className={cn(!staff && "max-sm:h-11")}
              >
                {pending ? "Salvataggio…" : "Salva test"}
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className={cn(!staff && "max-sm:h-11")}
                onClick={() => {
                  setAdding(false);
                  setError("");
                }}
              >
                Annulla
              </Button>
            </div>
          </fieldset>
        </form>
      )}
      {!adding && <FormError message={error} />}
      {paces && (
        <div className="rounded-2xl border bg-card p-4">
          <h3 className="font-semibold">
            {staff ? "Ritmi stimati" : "I tuoi ritmi stimati"}
          </h3>
          <p className="text-xs text-muted-foreground">
            Da «{paces.source.test}» del {formatDate(paces.source.date)} (
            {paces.source.result}).{" "}
            {staff
              ? "Sono una stima da adattare al piano."
              : "Sono un punto di partenza: il coach li adatta al tuo piano."}
            {paces.vo2max !== undefined &&
              ` VO₂max stimato: ${number(paces.vo2max)}.`}
          </p>
          <dl className="mt-3 grid gap-x-6 gap-y-1.5 text-sm sm:grid-cols-2">
            {paces.zones.map((z) => (
              <div
                key={z.name}
                className="flex justify-between gap-3 border-b py-1"
              >
                <dt className="text-muted-foreground">{z.name}</dt>
                <dd className="font-semibold tabular-nums">{z.pace}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-3 text-xs text-muted-foreground">
            Tempi possibili in gara:{" "}
            {paces.predictions
              .map((p) => `${p.label} ${p.time} (${p.pace})`)
              .join(" · ")}
          </p>
        </div>
      )}
      {history.length ? (
        <ul className="divide-y rounded-2xl border bg-card">
          {history.map(({ test: t, results: list, latest, best }) => (
            <li key={t.id} className="px-4 py-3">
              <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
                <div className="min-w-0">
                  <p className="font-semibold break-words">{t.label}</p>
                  <p className="text-xs text-muted-foreground">{t.group}</p>
                </div>
                <dl className="flex gap-4 text-sm">
                  <div className="text-right">
                    <dt className="text-xs text-muted-foreground">Ultimo</dt>
                    <dd className="font-semibold tabular-nums">
                      {testValueLabel(t, latest.value)}
                    </dd>
                  </div>
                  <div className="text-right">
                    <dt className="text-xs text-muted-foreground">Migliore</dt>
                    <dd className="font-semibold tabular-nums">
                      {testValueLabel(t, best.value)}
                    </dd>
                  </div>
                </dl>
              </div>
              <button
                type="button"
                aria-expanded={open === t.id}
                className="mt-1 text-xs text-muted-foreground underline underline-offset-4 hover:text-foreground"
                onClick={() => setOpen(open === t.id ? null : t.id)}
              >
                {open === t.id
                  ? "Nascondi lo storico"
                  : `Storico (${list.length})`}
              </button>
              {open === t.id && (
                <div className="mt-3 space-y-3">
                  {list.length > 1 && (
                    <TrendPlot
                      points={list.map((r) => ({
                        id: r.id,
                        date: r.date,
                        value: r.value,
                      }))}
                      format={(v) => testValueLabel(t, v)}
                      label={`Andamento di ${t.label}`}
                      latestLabel="Ultimo"
                      columnLabel="Risultato"
                      single=""
                    />
                  )}
                  <ul className="space-y-1 text-sm">
                    {list.toReversed().map((r) => (
                      <li
                        key={r.id}
                        className="flex items-center justify-between gap-3"
                      >
                        <span className="tabular-nums">
                          {formatDate(r.date)} · {testValueLabel(t, r.value)}
                          {r.loadKg ? ` · ${number(r.loadKg)} kg` : ""}
                          {r.notes ? ` · ${r.notes}` : ""}
                          {r.recordedBy && (
                            <span className="text-muted-foreground">
                              {" "}
                              · inserito da {r.recordedBy}
                            </span>
                          )}
                        </span>
                        {onCommand &&
                          !isQuestionnaireResult(r) &&
                          (staff || !r.recordedBy) && (
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              disabled={pending}
                              aria-label={`Archivia il test del ${formatDate(r.date)}`}
                              onClick={() => {
                                if (
                                  window.confirm(
                                    archiveQuestion("questo test", staff),
                                  )
                                )
                                  void run({ action: "removeTest", id: r.id });
                              }}
                            >
                              <Archive className="size-4" />
                            </Button>
                          )}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </li>
          ))}
        </ul>
      ) : (
        !adding && (
          <Empty
            icon={Gauge}
            title="Nessun test registrato"
            text="Quando il coach ti chiede un test, registralo qui con la data."
          />
        )
      )}
    </section>
  );
}
