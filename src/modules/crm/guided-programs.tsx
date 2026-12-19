"use client";

import Link from "next/link";
import { useState } from "react";
import { FileUp, Plus } from "lucide-react";
import { PageHeading } from "@/components/page-heading";
import { Button } from "@/components/ui/button";
import { todayRome } from "./fitness-logic";
import type { WorkoutPlan } from "./fitness-model";
import {
  AssignBlocksDialog,
  EnrollDialog,
  ImportBlockDialog,
} from "./guided-dialogs";
import { GuidedStatusBadge, guidedStudentPath } from "./guided-program-links";
import {
  guidedReady,
  guidedRows,
  guidedStateText,
  isAssignable,
  programBlocks,
} from "./guided-todo";
import { guidedLabel, levelLabel, type GuidedCategory } from "./plan-cycles";
import { PlanEditor } from "./plan-editor";
import { StatusChip } from "./plans-workspace";
import { updateCrm, useCan, useCrm, useHydrated } from "./store";
import { FormError, LocalNotice } from "./ui";

/** One guided program: the blocks everyone receives, and who follows it. */
export function GuidedProgram({ category }: { category: GuidedCategory }) {
  const state = useCrm();
  const hydrated = useHydrated();
  const can = useCan();
  const today = todayRome();
  const [editing, setEditing] = useState<WorkoutPlan | "new" | null>(null),
    [importing, setImporting] = useState(false),
    [assigning, setAssigning] = useState(false),
    [enrolling, setEnrolling] = useState(false),
    [error, setError] = useState("");
  if (!hydrated)
    return (
      <p role="status" className="py-12 text-sm text-muted-foreground">
        Caricamento…
      </p>
    );
  const label = guidedLabel(category);
  const canPlans = can("plans");
  const { blocks, archived, nextNumber } = programBlocks(state.plans, category);
  const rows = guidedRows(state, today, category).filter((r) => r.enrollment);
  const assignable = guidedReady(rows).filter(isAssignable);
  const runningOn = (plan: WorkoutPlan) =>
    rows.filter((r) => r.running?.planId === plan.id).length;
  const setStatus = async (id: string, status: "draft" | "archived") => {
    try {
      await updateCrm((s) => ({
        ...s,
        plans: s.plans?.map((p) => (p.id === id ? { ...p, status } : p)),
      }));
      setError("");
    } catch (e) {
      setError((e as Error).message);
    }
  };
  const title = (p: WorkoutPlan) => (
    <Link
      href={`/admin/piani/${encodeURIComponent(p.id)}`}
      className="min-w-0 text-sm font-medium underline-offset-4 hover:underline"
    >
      {p.title || "Senza titolo"}
    </Link>
  );
  return (
    <>
      <PageHeading
        title={label}
        description={
          <Link
            href="/admin/programmi-guidati"
            className="underline-offset-4 hover:underline"
          >
            Programmi guidati
          </Link>
        }
        action={
          canPlans && (
            <>
              <Button variant="outline" onClick={() => setImporting(true)}>
                <FileUp className="size-4" aria-hidden />
                Importa blocco
              </Button>
              <Button onClick={() => setEditing("new")}>
                <Plus className="size-4" aria-hidden />
                Nuovo blocco
              </Button>
            </>
          )
        }
      />
      <LocalNotice />
      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1.7fr)_minmax(280px,1fr)]">
        <div className="min-w-0 space-y-6">
          <section aria-labelledby="blocks-heading" className="space-y-3">
            <div>
              <h2 id="blocks-heading" className="text-base font-semibold">
                Blocchi del programma
              </h2>
              <p className="text-sm text-muted-foreground">
                Quattro settimane ciascuno, in ordine e uguali per tutti. Solo
                quelli pubblicati si possono assegnare.
              </p>
            </div>
            <FormError message={error} />
            {blocks.length ? (
              <ol className="space-y-2">
                {blocks.map((p) => {
                  const here = runningOn(p);
                  return (
                    <li
                      key={p.id}
                      className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 rounded-xl border bg-card px-4 py-3"
                    >
                      <div className="flex min-w-0 flex-1 basis-60 items-center gap-3">
                        <span
                          className="grid size-9 shrink-0 place-items-center rounded-lg bg-muted text-sm font-medium tabular-nums"
                          aria-hidden
                        >
                          {p.blockNumber ?? "–"}
                        </span>
                        <div className="min-w-0">
                          {title(p)}
                          <p className="text-xs text-muted-foreground">
                            {p.blockNumber
                              ? `Blocco ${p.blockNumber}`
                              : "Senza numero di blocco"}
                            {" · "}
                            {p.sessions.length}{" "}
                            {p.sessions.length === 1 ? "sessione" : "sessioni"}
                            {here
                              ? ` · ${here} ${here === 1 ? "iscritto" : "iscritti"} in corso`
                              : ""}
                          </p>
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <StatusChip status={p.status} />
                        {canPlans && (
                          <>
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => setEditing(p)}
                            >
                              Modifica
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => void setStatus(p.id, "archived")}
                            >
                              Archivia
                            </Button>
                          </>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ol>
            ) : (
              <p className="rounded-xl border border-dashed px-4 py-6 text-center text-sm text-muted-foreground">
                Nessun blocco. Importa il Blocco 1 o crealo qui.
              </p>
            )}
          </section>
          {archived.length > 0 && (
            <section aria-labelledby="archived-heading" className="space-y-2">
              <h2 id="archived-heading" className="text-base font-semibold">
                Archiviati
              </h2>
              <p className="text-sm text-muted-foreground">
                Non si assegnano più. Chi li ha già ricevuti li vede ancora.
              </p>
              <ul className="space-y-2">
                {archived.map((p) => (
                  <li
                    key={p.id}
                    className="flex min-h-12 items-center justify-between gap-3 rounded-xl border bg-card px-4 py-2.5 text-sm"
                  >
                    <span className="min-w-0">
                      {title(p)}
                      <span className="block text-muted-foreground">
                        {p.blockNumber
                          ? `Blocco ${p.blockNumber}`
                          : "Senza numero di blocco"}
                      </span>
                    </span>
                    {canPlans && (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => void setStatus(p.id, "draft")}
                      >
                        Ripristina
                      </Button>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
        <aside className="min-w-0">
          <section
            aria-labelledby="people-heading"
            className="rounded-2xl border bg-card"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3">
              <h2 id="people-heading" className="text-sm font-semibold">
                Iscritti{" "}
                <span className="font-normal text-muted-foreground">
                  ({rows.length})
                </span>
              </h2>
              {canPlans && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setEnrolling(true)}
                >
                  Iscrivi studente
                </Button>
              )}
            </div>
            {canPlans && assignable.length > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-subtle px-4 py-2.5 text-sm">
                <span>
                  {assignable.length}{" "}
                  {assignable.length === 1
                    ? "blocco da assegnare"
                    : "blocchi da assegnare"}
                </span>
                <Button size="sm" onClick={() => setAssigning(true)}>
                  {assignable.length === 1 ? "Assegna" : "Assegna tutti"}
                </Button>
              </div>
            )}
            {rows.length ? (
              <ul className="divide-y">
                {rows.map((row) => (
                  <li key={row.student.id}>
                    <Link
                      href={guidedStudentPath(category, row.student.id)}
                      className="block space-y-0.5 px-4 py-3 text-sm transition-colors hover:bg-subtle"
                    >
                      <span className="flex items-start justify-between gap-2">
                        <span className="min-w-0 font-medium">
                          {row.student.firstName} {row.student.lastName}
                        </span>
                        <GuidedStatusBadge status={row.status} />
                      </span>
                      <span className="block text-xs text-muted-foreground">
                        {guidedStateText(row.state, today)} · Livello{" "}
                        {levelLabel(row.level)}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="px-4 py-6 text-center text-sm text-muted-foreground">
                Nessuno studente segue {label}.
              </p>
            )}
          </section>
        </aside>
      </div>
      {editing && (
        <PlanEditor
          plan={editing === "new" ? undefined : editing}
          owner={{ guidedCategory: category, blockNumber: nextNumber }}
          close={() => setEditing(null)}
        />
      )}
      {importing && (
        <ImportBlockDialog
          category={category}
          nextBlock={nextNumber}
          close={() => setImporting(false)}
        />
      )}
      {enrolling && (
        <EnrollDialog category={category} close={() => setEnrolling(false)} />
      )}
      <AssignBlocksDialog
        rows={assigning ? assignable : []}
        close={() => setAssigning(false)}
      />
    </>
  );
}
