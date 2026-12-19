"use client";

import Link from "next/link";
import { useState } from "react";
import { Laptop, Search } from "lucide-react";
import { PageHeading } from "@/components/page-heading";
import { Button } from "@/components/ui/button";
import { PageTabs } from "@/components/ui/page-tabs";
import { SelectControl } from "@/components/ui/select-control";
import { formatDate } from "@/lib/format";
import { StudentIdentity } from "@/modules/students/components/student-identity";
import { todayRome } from "./fitness-logic";
import { normalize } from "./model";
import {
  daysBetween,
  includedPlans,
  packageCoachIds,
  plansDelivered,
  programCoachId,
  type SubscriptionStatus,
} from "./online-coaching";
import { coachingRows, coachingTodo } from "./coaching-todo";
import {
  SubscriptionStatusBadge,
  coachLabel,
  durationLabel,
} from "./online-coaching-view";
import { useCrm, useHydrated } from "./store";
import { studentAccess } from "./tier-access";
import { LocalNotice, control } from "./ui";
import { formatDay } from "./plan-cycles";
import { dueText } from "./coaching-client";

type Filter = "todo" | "all" | SubscriptionStatus;
const order: Record<SubscriptionStatus, number> = {
  expiring: 0,
  active: 1,
  upcoming: 2,
  expired: 3,
};

export function OnlineCoachingWorkspace() {
  const state = useCrm();
  const hydrated = useHydrated();
  // Opens on the plans to prepare, as Giorgio asked.
  const [status, setStatus] = useState<Filter>("todo");
  const [coach, setCoach] = useState("all");
  const [query, setQuery] = useState("");
  const today = todayRome();
  if (!hydrated)
    return (
      <p role="status" className="py-12 text-sm text-muted-foreground">
        Caricamento…
      </p>
    );
  const rows = coachingRows(state, today);
  const missing = state.students.filter(
    (s) =>
      !s.archived &&
      !s.onlineSubscriptions?.length &&
      !s.guidedPrograms?.length &&
      studentAccess(state, s).coaching,
  );
  const todo = coachingTodo(state, rows, today);
  type Row = (typeof rows)[number];
  // The coach belongs to each program: the next one when it has to be made.
  const nextCoach = (r: Row) =>
    programCoachId(
      r.subscription,
      plansDelivered(r.assigned, r.subscription) + 1,
    );
  const coachIds = new Map(
    rows.map((r) => [
      r.student.id,
      packageCoachIds(state, r.student.id, r.subscription),
    ]),
  );
  const coaches = state.admins.filter((a) =>
    [...coachIds.values()].some((ids) => ids.includes(a.id)),
  );
  const q = normalize(query);
  const matches = (r: Row) =>
    (coach === "all" ||
      (status === "todo"
        ? nextCoach(r) === coach
        : coachIds.get(r.student.id)!.includes(coach))) &&
    (!q ||
      normalize(
        `${r.student.firstName} ${r.student.lastName} ${r.student.email}`,
      ).includes(q));
  const todoVisible = todo.filter(matches);
  const visible = rows
    .filter(
      (r) =>
        status !== "todo" &&
        (status === "all" || r.status === status) &&
        matches(r),
    )
    .toSorted(
      (a, b) =>
        order[a.status] - order[b.status] ||
        a.subscription.endsOn.localeCompare(b.subscription.endsOn),
    );
  const count = (s: SubscriptionStatus) =>
    rows.filter((r) => r.status === s).length;
  const filtered =
    (status !== "all" && status !== "todo") ||
    coach !== "all" ||
    Boolean(query);
  return (
    <>
      <PageHeading
        title="Coaching online"
        description="Clienti, scadenze e coach. Ogni mese di abbonamento include un piano da quattro settimane: apri un cliente per il piano in corso, le bozze e lo storico."
      />
      <LocalNotice />
      {rows.length > 0 && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border bg-card p-2 sm:px-3">
          <PageTabs
            label="Stato degli abbonamenti"
            className="border-0 pt-0 pb-0 [&_[role=tab]]:h-10 [&_[role=tab]]:after:hidden"
            value={status}
            onChange={(v) => setStatus(v as Filter)}
            tabs={[
              { value: "todo", label: "Da fare", count: todo.length },
              { value: "active", label: "Attivi", count: count("active") },
              { value: "all", label: "Tutti", count: rows.length },
              {
                value: "expiring",
                label: "In scadenza",
                count: count("expiring"),
              },
              {
                value: "upcoming",
                label: "Da iniziare",
                count: count("upcoming"),
              },
              { value: "expired", label: "Scaduti", count: count("expired") },
            ]}
          />
          <div className="flex min-w-0 flex-1 flex-wrap gap-2 sm:flex-none">
            <div className="min-w-36 flex-1 sm:w-44">
              <SelectControl
                aria-label="Filtra per coach"
                className={`${control} rounded-xl`}
                value={coach}
                onChange={(e) => setCoach(e.target.value)}
              >
                <option value="all">Tutti i coach</option>
                {coaches.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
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
      {status === "todo" && rows.length > 0 ? (
        todoVisible.length ? (
          <section
            aria-labelledby="todo-heading"
            className="overflow-hidden rounded-2xl border bg-card"
          >
            <div className="flex items-center justify-between border-b bg-subtle px-4 py-2.5">
              <h2 id="todo-heading" className="text-sm font-semibold">
                Programmi da fare
              </h2>
              <span
                aria-live="polite"
                className="text-xs text-muted-foreground"
              >
                {todoVisible.length}{" "}
                {todoVisible.length === 1 ? "cliente" : "clienti"}
              </span>
            </div>
            <ul className="divide-y">
              {todoVisible.map((row, i) => {
                const { student, subscription: s, due, assigned } = row;
                return (
                  <li key={student.id}>
                    <Link
                      href={`/admin/coaching-online/${encodeURIComponent(student.id)}`}
                      className="grid gap-x-4 gap-y-1 px-4 py-3 text-sm transition-colors hover:bg-subtle sm:grid-cols-[minmax(0,1.4fr)_minmax(0,1.6fr)_12rem] sm:items-center"
                    >
                      <StudentIdentity student={student} index={i} />
                      <p className="text-muted-foreground">
                        {dueText(due, today)}
                        <span className="block text-xs">
                          Coach: {coachLabel(state, nextCoach(row))}
                        </span>
                      </p>
                      <p className="text-xs text-muted-foreground tabular-nums sm:text-right">
                        {due.dueOn <= today
                          ? "Da fare subito"
                          : `Entro il ${formatDay(due.dueOn)}`}{" "}
                        · piano {plansDelivered(assigned, s) + 1} di{" "}
                        {includedPlans(s)}
                      </p>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </section>
        ) : (
          <div className="flex min-h-48 flex-col items-center justify-center rounded-3xl border bg-card px-6 py-10 text-center">
            <span className="mb-4 grid size-12 place-items-center rounded-full bg-muted text-[var(--workspace-accent)]">
              <Laptop className="size-5" strokeWidth={1.75} />
            </span>
            <h2 className="text-base font-medium">
              Nessun programma da preparare
            </h2>
            <p className="mt-1 max-w-sm text-sm leading-6 text-muted-foreground">
              {coach !== "all" || query
                ? "Nessun programma da fare corrisponde ai filtri."
                : "Quando un cliente entra nell’ultima settimana del suo ciclo, il prossimo programma compare qui."}
            </p>
          </div>
        )
      ) : !visible.length ? (
        <div className="flex min-h-64 flex-col items-center justify-center rounded-3xl border bg-card px-6 py-12 text-center">
          <span className="mb-4 grid size-12 place-items-center rounded-full bg-muted text-[var(--workspace-accent)]">
            <Laptop className="size-5" strokeWidth={1.75} />
          </span>
          <h2 className="text-base font-medium">
            {filtered ? "Nessun abbonamento trovato" : "Nessun abbonamento"}
          </h2>
          <p className="mt-1 max-w-sm text-sm leading-6 text-muted-foreground">
            {filtered
              ? "Nessun abbonamento corrisponde ai filtri selezionati."
              : "Crea un abbonamento dalla scheda dello studente, nella sezione Coaching online."}
          </p>
          {filtered ? (
            <Button
              className="mt-5"
              variant="outline"
              onClick={() => {
                setStatus("todo");
                setCoach("all");
                setQuery("");
              }}
            >
              Azzera filtri
            </Button>
          ) : (
            <Button asChild className="mt-5" variant="outline">
              <Link href="/admin/studenti">Vai agli studenti</Link>
            </Button>
          )}
        </div>
      ) : (
        <div className="overflow-hidden rounded-2xl border bg-card">
          <div className="flex items-center justify-between border-b bg-subtle px-4 py-2.5">
            <h2 className="text-sm font-semibold">Clienti</h2>
            <span aria-live="polite" className="text-xs text-muted-foreground">
              {visible.length} {visible.length === 1 ? "cliente" : "clienti"}
            </span>
          </div>
          <ul className="divide-y">
            {visible.map(
              ({ student, subscription: s, status, assigned }, i) => {
                const left = daysBetween(today, s.endsOn);
                return (
                  <li key={student.id}>
                    <Link
                      href={`/admin/coaching-online/${encodeURIComponent(student.id)}`}
                      className="grid gap-x-4 gap-y-2 px-4 py-3.5 text-sm transition-colors hover:bg-subtle sm:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1fr)_8.5rem] sm:items-center"
                    >
                      <StudentIdentity student={student} index={i} />
                      <div className="min-w-0">
                        <p className="font-medium">
                          {durationLabel(s.durationMonths)}
                        </p>
                        <p className="text-muted-foreground tabular-nums">
                          {formatDate(s.startsOn)} → {formatDate(s.endsOn)}
                        </p>
                      </div>
                      <div className="min-w-0">
                        <p className="truncate">
                          {coachIds
                            .get(student.id)!
                            .map((id) => coachLabel(state, id))
                            .join(", ")}
                        </p>
                        <p className="text-muted-foreground tabular-nums">
                          Piani {plansDelivered(assigned, s)} di{" "}
                          {includedPlans(s)}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 sm:flex-col sm:items-end">
                        <SubscriptionStatusBadge status={status} />
                        <span className="text-xs text-muted-foreground tabular-nums">
                          {status === "expired"
                            ? `Scaduto da ${-left} ${-left === 1 ? "giorno" : "giorni"}`
                            : status === "upcoming"
                              ? `Inizia tra ${daysBetween(today, s.startsOn)} gg`
                              : left === 0
                                ? "Scade oggi"
                                : `Scade tra ${left} ${left === 1 ? "giorno" : "giorni"}`}
                        </span>
                      </div>
                    </Link>
                  </li>
                );
              },
            )}
          </ul>
        </div>
      )}
      {missing.length > 0 && (
        <section className="mt-6 rounded-2xl border bg-card p-4">
          <h2 className="text-sm font-semibold">
            Con accesso ai piani ma senza abbonamento
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Questi studenti hanno un tier con i piani attivi. Apri la scheda per
            registrare il loro abbonamento.
          </p>
          <ul className="mt-3 flex flex-wrap gap-2">
            {missing.map((student) => (
              <li key={student.id}>
                <Link
                  href={`/admin/studenti/${encodeURIComponent(student.id)}?tab=coaching`}
                  className="inline-flex min-h-10 items-center rounded-full border px-3 text-sm hover:bg-subtle"
                >
                  {student.firstName} {student.lastName}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
