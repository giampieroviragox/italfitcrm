"use client";

import Link from "next/link";
import { useState } from "react";
import { Dumbbell, Plus, Search } from "lucide-react";
import { PageHeading } from "@/components/page-heading";
import { Button } from "@/components/ui/button";
import { PageTabs } from "@/components/ui/page-tabs";
import { SelectControl } from "@/components/ui/select-control";
import { StudentIdentity } from "@/modules/students/components/student-identity";
import { todayRome } from "./fitness-logic";
import { AssignBlocksDialog, EnrollDialog } from "./guided-dialogs";
import { GuidedStatusBadge, guidedStudentPath } from "./guided-program-links";
import {
  guidedMissingBlocks,
  guidedReady,
  guidedRows,
  guidedRowText,
  isAssignable,
  programBlocks,
  type GuidedRow,
  type GuidedStatus,
} from "./guided-todo";
import { normalize } from "./model";
import { daysBetween } from "./online-coaching";
import {
  assignmentPeriod,
  formatDay,
  guidedCategories,
  guidedLabel,
  levelLabel,
} from "./plan-cycles";
import { useCan, useCrm, useHydrated } from "./store";
import { LocalNotice, control } from "./ui";

type Filter = "todo" | "all" | GuidedStatus;
const order: Record<GuidedStatus, number> = {
  unpaid: 0,
  ready: 1,
  waiting: 2,
  running: 3,
  upcoming: 4,
  left: 5,
};

/** Days left in the cycle, or how long until it starts. */
function timing(row: GuidedRow, today: string) {
  if (row.status === "left") return "";
  if (row.running) {
    const left = daysBetween(today, assignmentPeriod(row.running).endsOn);
    return left === 0
      ? "Finisce oggi"
      : `Finisce tra ${left} ${left === 1 ? "giorno" : "giorni"}`;
  }
  if (row.state.state === "running") return "";
  const start =
    row.state.state === "planned" ? row.state.startsOn : row.state.dueOn;
  const days = daysBetween(today, start);
  return days > 0
    ? `Inizia tra ${days} ${days === 1 ? "giorno" : "giorni"}`
    : "Da fare subito";
}

/** Guided programs, worked like Coaching online: what to do, then everyone. */
export function GuidedWorkspace() {
  const state = useCrm();
  const hydrated = useHydrated();
  const can = useCan();
  const today = todayRome();
  const [status, setStatus] = useState<Filter>("todo"),
    [program, setProgram] = useState("all"),
    [query, setQuery] = useState(""),
    [enrolling, setEnrolling] = useState(false),
    [assigning, setAssigning] = useState(false);
  if (!hydrated)
    return (
      <p role="status" className="py-12 text-sm text-muted-foreground">
        Caricamento…
      </p>
    );
  const canPlans = can("plans");
  const rows = guidedRows(state, today);
  const enrolled = rows.filter((r) => r.enrollment);
  const q = normalize(query);
  const matches = (r: GuidedRow) =>
    (program === "all" || r.category === program) &&
    (!q ||
      normalize(
        `${r.student.firstName} ${r.student.lastName} ${r.student.email}`,
      ).includes(q));
  const found = rows.filter(matches);
  const ready = guidedReady(found);
  const assignable = ready.filter(isAssignable);
  const missing = guidedMissingBlocks(state, found);
  const unpaid = found.filter((r) => r.status === "unpaid");
  const visible = found
    .filter((r) =>
      status === "all" ? r.status !== "left" : r.status === status,
    )
    .toSorted((a, b) => order[a.status] - order[b.status]);
  const count = (s: GuidedStatus) => rows.filter((r) => r.status === s).length;
  const filtered = program !== "all" || Boolean(query);
  const reset = () => {
    setStatus("todo");
    setProgram("all");
    setQuery("");
  };
  return (
    <>
      <PageHeading
        title="Programmi guidati"
        description="Iscritti, blocchi e scadenze. Ogni programma va a blocchi da quattro settimane, uguali per tutti: apri un iscritto per il blocco in corso e lo storico."
        action={
          canPlans && (
            <Button onClick={() => setEnrolling(true)}>
              <Plus className="size-4" aria-hidden />
              Iscrivi studente
            </Button>
          )
        }
      />
      <LocalNotice />
      <section aria-labelledby="programs-heading" className="mb-6">
        <h2 id="programs-heading" className="mb-2 text-sm font-semibold">
          I programmi e i loro blocchi
        </h2>
        <ul className="grid grid-cols-2 gap-2 sm:gap-3 xl:grid-cols-4">
          {guidedCategories.map((c) => {
            const { blocks } = programBlocks(state.plans, c.id);
            const drafts = blocks.filter((b) => b.status === "draft").length;
            const published = blocks.length - drafts;
            const people = enrolled.filter((r) => r.category === c.id).length;
            return (
              <li key={c.id}>
                <Link
                  href={`/admin/programmi-guidati/${c.id}`}
                  className="block h-full rounded-2xl border bg-card px-4 py-3 transition-colors hover:bg-subtle"
                >
                  <span className="flex flex-wrap items-baseline justify-between gap-x-2">
                    <span className="text-sm font-medium">{c.label}</span>
                    <span className="text-xs text-muted-foreground tabular-nums">
                      {people} {people === 1 ? "iscritto" : "iscritti"}
                    </span>
                  </span>
                  <span className="mt-0.5 block text-xs text-muted-foreground tabular-nums">
                    {blocks.length
                      ? [
                          published &&
                            `${published} ${published === 1 ? "blocco pubblicato" : "blocchi pubblicati"}`,
                          drafts &&
                            `${drafts} ${drafts === 1 ? "bozza" : "bozze"}`,
                        ]
                          .filter(Boolean)
                          .join(" · ")
                      : "Nessun blocco"}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      </section>
      {rows.length > 0 && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border bg-card p-2 sm:px-3">
          <PageTabs
            label="Stato degli iscritti"
            className="border-0 pt-0 pb-0 [&_[role=tab]]:h-10 [&_[role=tab]]:after:hidden"
            value={status}
            onChange={(v) => setStatus(v as Filter)}
            tabs={[
              {
                value: "todo",
                label: "Da fare",
                count:
                  count("ready") +
                  count("unpaid") +
                  guidedMissingBlocks(state, rows).length,
              },
              { value: "running", label: "In corso", count: count("running") },
              { value: "all", label: "Tutti", count: enrolled.length },
              {
                value: "upcoming",
                label: "Da iniziare",
                count: count("upcoming"),
              },
              {
                value: "left",
                label: "Non più iscritti",
                count: count("left"),
              },
            ]}
          />
          <div className="flex min-w-0 flex-1 flex-wrap gap-2 sm:flex-none">
            <div className="min-w-36 flex-1 sm:w-44">
              <SelectControl
                aria-label="Filtra per programma"
                className={`${control} rounded-xl`}
                value={program}
                onChange={(e) => setProgram(e.target.value)}
              >
                <option value="all">Tutti i programmi</option>
                {guidedCategories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label}
                  </option>
                ))}
              </SelectControl>
            </div>
            <div className="relative min-w-40 flex-1 sm:w-56">
              <Search
                className="absolute top-3 left-3 size-4 text-muted-foreground"
                aria-hidden
              />
              <input
                aria-label="Cerca studenti"
                placeholder="Cerca uno studente…"
                className={`${control} rounded-xl pl-9`}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </div>
          </div>
        </div>
      )}
      {!rows.length ? (
        <Empty
          title="Nessun iscritto"
          text="Iscrivi uno studente a un programma: parte dal Blocco 1 e riceve il successivo ogni quattro settimane."
        />
      ) : status === "todo" ? (
        ready.length + missing.length + unpaid.length ? (
          <div className="space-y-4">
            {unpaid.length > 0 && (
              <section
                aria-labelledby="unpaid-heading"
                className="overflow-hidden rounded-2xl border bg-card"
              >
                <div className="flex min-h-12 items-center border-b bg-subtle px-4 py-2">
                  <h2 id="unpaid-heading" className="text-sm font-semibold">
                    Rinnovi non pagati
                  </h2>
                </div>
                <ul className="divide-y">
                  {unpaid.map((row, i) => (
                    <li key={`${row.student.id}:${row.category}`}>
                      <Link
                        href={guidedStudentPath(row.category, row.student.id)}
                        className="grid gap-x-4 gap-y-1 px-4 py-3 text-sm transition-colors hover:bg-subtle sm:grid-cols-[minmax(0,1.4fr)_minmax(0,1.6fr)_12rem] sm:items-center"
                      >
                        <StudentIdentity student={row.student} index={i} />
                        <p className="text-muted-foreground">
                          Programma chiuso: Stripe riprova da solo
                        </p>
                        <p className="text-xs text-muted-foreground sm:text-right">
                          {guidedLabel(row.category)}
                        </p>
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            )}
            {ready.length > 0 && (
              <section
                aria-labelledby="ready-heading"
                className="overflow-hidden rounded-2xl border bg-card"
              >
                <div className="flex min-h-12 flex-wrap items-center justify-between gap-2 border-b bg-subtle px-4 py-2">
                  <h2 id="ready-heading" className="text-sm font-semibold">
                    Blocchi da assegnare
                  </h2>
                  {canPlans && assignable.length > 1 && (
                    <Button size="sm" onClick={() => setAssigning(true)}>
                      Assegna tutti ({assignable.length})
                    </Button>
                  )}
                </div>
                <ul className="divide-y">
                  {ready.map((row, i) => (
                    <li key={`${row.student.id}:${row.category}`}>
                      <Link
                        href={guidedStudentPath(row.category, row.student.id)}
                        className="grid gap-x-4 gap-y-1 px-4 py-3 text-sm transition-colors hover:bg-subtle sm:grid-cols-[minmax(0,1.4fr)_minmax(0,1.6fr)_12rem] sm:items-center"
                      >
                        <StudentIdentity student={row.student} index={i} />
                        <p className="text-muted-foreground">
                          {row.enabled
                            ? guidedRowText(row, today)
                            : "Il suo tier non include i programmi guidati"}
                        </p>
                        <p className="text-xs text-muted-foreground sm:text-right">
                          {guidedLabel(row.category)} · Livello{" "}
                          {levelLabel(row.level)}
                        </p>
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            )}
            {missing.length > 0 && (
              <section
                aria-labelledby="missing-heading"
                className="overflow-hidden rounded-2xl border bg-card"
              >
                <div className="flex min-h-12 items-center border-b bg-subtle px-4 py-2">
                  <h2 id="missing-heading" className="text-sm font-semibold">
                    Blocchi da pubblicare
                  </h2>
                </div>
                <ul className="divide-y">
                  {missing.map((b) => (
                    <li key={`${b.category}:${b.blockNumber}`}>
                      <Link
                        href={`/admin/programmi-guidati/${b.category}`}
                        className="grid gap-x-4 gap-y-1 px-4 py-3 text-sm transition-colors hover:bg-subtle sm:grid-cols-[minmax(0,1.4fr)_minmax(0,1.6fr)_12rem] sm:items-center"
                      >
                        <span className="font-medium">
                          {guidedLabel(b.category)} · Blocco {b.blockNumber}
                        </span>
                        <span className="text-muted-foreground">
                          {b.students.length === 1
                            ? `Lo aspetta ${b.students[0]!.firstName} ${b.students[0]!.lastName}`
                            : `Lo aspettano ${b.students.length} iscritti`}{" "}
                          {b.dueOn <= today
                            ? "da subito"
                            : `dal ${formatDay(b.dueOn)}`}
                        </span>
                        <span className="text-xs text-muted-foreground sm:text-right">
                          {b.draft
                            ? "Bozza pronta da pubblicare"
                            : "Ancora da creare"}
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>
        ) : (
          <Empty
            title="Nessun blocco da assegnare"
            text={
              filtered
                ? "Niente da fare corrisponde ai filtri."
                : "Quando un iscritto entra nell’ultima settimana del suo blocco, il successivo compare qui."
            }
            reset={filtered ? reset : undefined}
          />
        )
      ) : visible.length ? (
        <div className="overflow-hidden rounded-2xl border bg-card">
          <div className="flex items-center justify-between border-b bg-subtle px-4 py-2.5">
            <h2 className="text-sm font-semibold">Iscritti</h2>
            <span aria-live="polite" className="text-xs text-muted-foreground">
              {visible.length} {visible.length === 1 ? "iscritto" : "iscritti"}
            </span>
          </div>
          <ul className="divide-y">
            {visible.map((row, i) => {
              const block = row.running ?? row.latest;
              return (
                <li key={`${row.student.id}:${row.category}`}>
                  <Link
                    href={guidedStudentPath(row.category, row.student.id)}
                    className="grid gap-x-4 gap-y-2 px-4 py-3.5 text-sm transition-colors hover:bg-subtle sm:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1fr)_8.5rem] sm:items-center"
                  >
                    <StudentIdentity student={row.student} index={i} />
                    <div className="min-w-0">
                      <p className="font-medium">{guidedLabel(row.category)}</p>
                      <p className="text-muted-foreground">
                        Livello {levelLabel(row.level)}
                      </p>
                    </div>
                    <div className="min-w-0">
                      <p>
                        {block
                          ? `Blocco ${block.blockNumber ?? 1}`
                          : "Nessun blocco ricevuto"}
                      </p>
                      <p className="text-muted-foreground tabular-nums">
                        {block
                          ? `${formatDay(assignmentPeriod(block).startsOn)} → ${formatDay(assignmentPeriod(block).endsOn)}`
                          : row.enrollment &&
                            `Iscritto dal ${formatDay(row.enrollment.startsOn)}`}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 sm:flex-col sm:items-end">
                      <GuidedStatusBadge status={row.status} />
                      <span className="text-xs text-muted-foreground tabular-nums">
                        {timing(row, today)}
                      </span>
                    </div>
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ) : (
        <Empty
          title="Nessun iscritto trovato"
          text="Nessun iscritto corrisponde ai filtri selezionati."
          reset={reset}
        />
      )}
      {enrolling && <EnrollDialog close={() => setEnrolling(false)} />}
      <AssignBlocksDialog
        rows={assigning ? assignable : []}
        close={() => setAssigning(false)}
      />
    </>
  );
}

function Empty({
  title,
  text,
  reset,
}: {
  title: string;
  text: string;
  reset?: () => void;
}) {
  return (
    <div className="flex min-h-48 flex-col items-center justify-center rounded-3xl border bg-card px-6 py-10 text-center">
      <span className="mb-4 grid size-12 place-items-center rounded-full bg-muted text-[var(--workspace-accent)]">
        <Dumbbell className="size-5" strokeWidth={1.75} aria-hidden />
      </span>
      <h2 className="text-base font-medium">{title}</h2>
      <p className="mt-1 max-w-sm text-sm leading-6 text-muted-foreground">
        {text}
      </p>
      {reset && (
        <Button className="mt-5" variant="outline" onClick={reset}>
          Azzera filtri
        </Button>
      )}
    </div>
  );
}
