"use client";

import Link from "next/link";
import { useState } from "react";
import { Plus } from "lucide-react";
import { PageHeading } from "@/components/page-heading";
import { Button } from "@/components/ui/button";
import { SelectControl } from "@/components/ui/select-control";
import { CoachingBriefing } from "./coaching-briefing";
import { ConfirmDialog } from "./confirm-dialog";
import { todayRome } from "./fitness-logic";
import type { PlanAssignment } from "./fitness-model";
import { AssignBlocksDialog, EnrollDialog } from "./guided-dialogs";
import { GuidedProgramLinks, GuidedStatusBadge } from "./guided-program-links";
import { GuidedBilling } from "./guided-billing-view";
import { isLive } from "./guided-subscriptions";
import {
  blockSlots,
  guidedRow,
  guidedRowText,
  isAssignable,
  setGuidedEnrollment,
} from "./guided-todo";
import { IntakeStatusCard } from "./intake-view";
import {
  activePlans,
  assignmentPeriod,
  formatDay,
  guidedLabel,
  guidedLevels,
  type GuidedCategory,
  type GuidedLevel,
} from "./plan-cycles";
import {
  ArchiveAssignmentDialog,
  AssignedPlan,
  ClosedCycle,
} from "./plans-workspace";
import { updateCrm, useCan, useCrm, useHydrated } from "./store";
import { FormError, LocalNotice, control } from "./ui";

/** A student of a guided program: same page as a Coaching online client. */
export function GuidedClient({
  category,
  id,
}: {
  category: GuidedCategory;
  id: string;
}) {
  const state = useCrm();
  const hydrated = useHydrated();
  const can = useCan();
  const today = todayRome();
  const [archiving, setArchiving] = useState<PlanAssignment | null>(null),
    [assigning, setAssigning] = useState(false),
    [enrolling, setEnrolling] = useState(false),
    [leaving, setLeaving] = useState(false),
    [error, setError] = useState("");
  if (!hydrated)
    return (
      <p role="status" className="py-12 text-sm text-muted-foreground">
        Caricamento…
      </p>
    );
  const label = guidedLabel(category);
  const student = state.students.find((s) => s.id === id);
  const row = student && guidedRow(state, student, category, today);
  if (!student || !row)
    return (
      <>
        <h1 className="text-xl font-medium">
          {student
            ? `${student.firstName} ${student.lastName} non segue ${label}`
            : "Studente non trovato"}
        </h1>
        <Link
          href={`/admin/programmi-guidati/${category}`}
          className="mt-4 inline-block text-sm underline"
        >
          {label}
        </Link>
      </>
    );
  const canPlans = can("plans") && !student.archived;
  const { enrollment, running, level, subscription } = row;
  const byStart = (a: PlanAssignment, b: PlanAssignment) =>
    assignmentPeriod(a).startsOn.localeCompare(assignmentPeriod(b).startsOn);
  const mine = activePlans(row.track);
  const upcoming = mine
    .filter((a) => assignmentPeriod(a).startsOn > today)
    .toSorted(byStart);
  const past = mine
    .filter((a) => assignmentPeriod(a).endsOn < today)
    .toSorted((a, b) => byStart(b, a));
  const archived = row.track
    .filter((a) => a.archivedAt)
    .toSorted((a, b) => b.archivedAt!.localeCompare(a.archivedAt!));
  const due = row.state.state === "due" ? row.state : undefined;
  const cycle = (a: PlanAssignment) => (
    <AssignedPlan
      key={a.id}
      assignment={a}
      onArchive={canPlans ? () => setArchiving(a) : undefined}
    />
  );
  const closedCycle = (a: PlanAssignment) => (
    <ClosedCycle
      key={a.id}
      assignment={a}
      place={`Blocco ${a.blockNumber ?? 1}`}
      onRestore={canPlans ? () => setArchiving(a) : undefined}
    >
      {cycle(a)}
    </ClosedCycle>
  );
  const setLevel = async (next: GuidedLevel) => {
    if (!enrollment) return;
    try {
      await updateCrm((s) =>
        setGuidedEnrollment(s, id, category, {
          startsOn: enrollment.startsOn,
          level: next,
        }),
      );
      setError("");
    } catch (e) {
      setError((e as Error).message);
    }
  };
  return (
    <>
      <PageHeading
        title={`${student.firstName} ${student.lastName}`.trim()}
        description={
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <Link
              href={`/admin/programmi-guidati/${category}`}
              className="underline-offset-4 hover:underline"
            >
              {label}
            </Link>
            <Link
              href={`/admin/studenti/${encodeURIComponent(id)}`}
              className="underline-offset-4 hover:underline"
            >
              Scheda studente
            </Link>
          </span>
        }
        action={
          canPlans &&
          (!enrollment ? (
            <Button onClick={() => setEnrolling(true)}>
              <Plus className="size-4" aria-hidden />
              Iscrivi di nuovo
            </Button>
          ) : (
            isAssignable(row) && (
              <Button onClick={() => setAssigning(true)}>
                <Plus className="size-4" aria-hidden />
                Assegna Blocco {row.state.blockNumber}
              </Button>
            )
          ))
        }
      />
      <LocalNotice />
      {enrollment && !row.enabled && (
        <p className="mb-4 rounded-xl bg-muted px-4 py-3 text-sm">
          Il tier di questo studente non include i programmi guidati.
        </p>
      )}
      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1.7fr)_minmax(280px,1fr)]">
        <div className="min-w-0 space-y-6">
          <section aria-labelledby="running-heading" className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 id="running-heading" className="text-base font-semibold">
                Blocco in corso
              </h2>
              {enrollment && (
                <p
                  className={`text-sm ${["ready", "waiting", "unpaid"].includes(row.status) ? "font-medium text-[var(--workspace-accent)]" : "text-muted-foreground"}`}
                >
                  {guidedRowText(row, today)}
                </p>
              )}
            </div>
            {running ? (
              cycle(running)
            ) : (
              <p className="rounded-xl border border-dashed px-4 py-6 text-center text-sm text-muted-foreground">
                Nessun blocco in corso oggi.
              </p>
            )}
          </section>
          {upcoming.length > 0 && (
            <section aria-labelledby="next-heading" className="space-y-3">
              <h2 id="next-heading" className="text-base font-semibold">
                Prossimi blocchi
              </h2>
              {upcoming.map(cycle)}
            </section>
          )}
          <section aria-labelledby="history-heading" className="space-y-2">
            <h2 id="history-heading" className="text-base font-semibold">
              Storico
            </h2>
            {past.length ? (
              <ul className="space-y-2">{past.map(closedCycle)}</ul>
            ) : (
              <p className="text-sm text-muted-foreground">
                Nessun blocco concluso.
              </p>
            )}
          </section>
          {archived.length > 0 && (
            <section aria-labelledby="archived-heading" className="space-y-2">
              <h2 id="archived-heading" className="text-base font-semibold">
                Archiviati
              </h2>
              <p className="text-sm text-muted-foreground">
                Lo studente non li vede e il blocco torna da assegnare.
              </p>
              <ul className="space-y-2">{archived.map(closedCycle)}</ul>
            </section>
          )}
        </div>
        <aside className="min-w-0 space-y-6">
          <section className="rounded-2xl border bg-card p-4">
            <h2 className="text-sm font-semibold">Iscrizione</h2>
            <dl className="mt-3 grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-4 gap-y-2 text-sm">
              <dt className="text-muted-foreground">Stato</dt>
              <dd>
                <GuidedStatusBadge status={row.status} />
              </dd>
              <dt className="text-muted-foreground">Programma</dt>
              <dd>{label}</dd>
              {enrollment && (
                <>
                  <dt className="text-muted-foreground">Iscritto dal</dt>
                  <dd>{formatDay(enrollment.startsOn)}</dd>
                  <dt className="text-muted-foreground">Livello</dt>
                  <dd>
                    {canPlans ? (
                      <SelectControl
                        aria-label="Livello, dal prossimo blocco"
                        className={control}
                        value={level}
                        onChange={(e) =>
                          void setLevel(e.target.value as GuidedLevel)
                        }
                      >
                        {guidedLevels.map((l) => (
                          <option key={l.id} value={l.id}>
                            {l.label}
                          </option>
                        ))}
                      </SelectControl>
                    ) : (
                      guidedLevels.find((l) => l.id === level)?.label
                    )}
                  </dd>
                </>
              )}
            </dl>
            {enrollment && (
              <p className="mt-2 text-xs text-muted-foreground">
                Il livello nuovo vale dal prossimo blocco.
              </p>
            )}
            <FormError message={leaving ? "" : error} />
            <h3 className="mt-4 text-xs font-medium text-muted-foreground">
              Blocchi del programma
            </h3>
            <ol className="mt-2 space-y-1.5 text-sm">
              {blockSlots(state.plans, row).map((slot) => (
                <li
                  key={slot.number}
                  className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3"
                >
                  <span className="text-muted-foreground tabular-nums">
                    {slot.number}
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate">
                      {slot.assignment?.snapshot.title ??
                        slot.plan?.title ??
                        "Da creare"}
                    </span>
                    <span className="text-xs text-muted-foreground tabular-nums">
                      {slot.assignment
                        ? `${formatDay(assignmentPeriod(slot.assignment).startsOn)} → ${formatDay(assignmentPeriod(slot.assignment).endsOn)}`
                        : [
                            slot.plan?.status === "published"
                              ? "Pubblicato"
                              : slot.plan
                                ? "Bozza da pubblicare"
                                : "",
                            enrollment &&
                              due?.blockNumber === slot.number &&
                              `tocca dal ${formatDay(due.dueOn)}`,
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                    </span>
                  </span>
                </li>
              ))}
            </ol>
            {enrollment &&
              canPlans &&
              !(subscription && isLive(subscription)) && (
                <Button
                  variant="outline"
                  size="sm"
                  className="mt-4"
                  onClick={() => {
                    setError("");
                    setLeaving(true);
                  }}
                >
                  Disiscrivi
                </Button>
              )}
          </section>
          {subscription && <GuidedBilling subscription={subscription} />}
          {can("students.private") && (
            <>
              <CoachingBriefing
                student={student}
                cycles={[
                  ...upcoming.toReversed(),
                  ...(running ? [running] : []),
                  ...past,
                ]}
                today={today}
                title="Come sta andando"
              />
              <IntakeStatusCard student={student} />
            </>
          )}
          <GuidedProgramLinks
            student={student}
            except={category}
            title="Altri programmi guidati"
          />
          {Boolean(student.onlineSubscriptions?.length) && (
            <Link
              href={`/admin/coaching-online/${encodeURIComponent(id)}`}
              className="block rounded-2xl border bg-card px-4 py-3 text-sm font-medium transition-colors hover:bg-subtle"
            >
              Segue anche il Coaching online
            </Link>
          )}
        </aside>
      </div>
      {enrolling && (
        <EnrollDialog
          category={category}
          studentId={id}
          level={level}
          close={() => setEnrolling(false)}
        />
      )}
      <AssignBlocksDialog
        rows={assigning && isAssignable(row) ? [row] : []}
        close={() => setAssigning(false)}
      />
      <ArchiveAssignmentDialog
        assignment={archiving}
        close={() => setArchiving(null)}
      />
      <ConfirmDialog
        open={leaving}
        error={error}
        title={`Disiscrivere ${student.firstName} da ${label}?`}
        description={
          row.track.length
            ? "Non riceverà più nuovi blocchi. Quelli già ricevuti restano nella sua area. Lo ritrovi in «Non più iscritti» e puoi iscriverlo di nuovo: riparte dal blocco successivo."
            : "Non ha ancora ricevuto blocchi. Puoi iscriverlo di nuovo quando vuoi: parte dal Blocco 1."
        }
        confirmLabel="Disiscrivi"
        onCancel={() => {
          setLeaving(false);
          setError("");
        }}
        onConfirm={async () => {
          try {
            await updateCrm((s) =>
              setGuidedEnrollment(s, id, category, undefined),
            );
            setLeaving(false);
            setError("");
          } catch (e) {
            setError((e as Error).message);
          }
        }}
      />
    </>
  );
}
