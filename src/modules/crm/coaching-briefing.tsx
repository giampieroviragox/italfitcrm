"use client";

import { formatDate } from "@/lib/format";
import { Button } from "@/components/ui/button";
import type { CrmStudent } from "./model";
import type { PlanAssignment } from "./fitness-model";
import {
  daysUntil,
  feedbackFor,
  overallRatings,
  sessionLengths,
} from "./cycle-feedback";
import { assignmentPeriod, formatDay } from "./plan-cycles";
import { useStudentDetail } from "./store";

/** Weeks ahead in which a race changes the next plan. */
const raceWeeks = 8;

/**
 * What the coach needs before writing the next plan: how the last cycle went
 * (sessions done, effort), the latest end-of-cycle questionnaire and the
 * races coming up.
 */
export function CoachingBriefing({
  student,
  cycles,
  today,
  title = "Per il prossimo piano",
}: {
  student: CrmStudent;
  /** Cycles of one track (personal or guided), newest first. */
  cycles: PlanAssignment[];
  today: string;
  title?: string;
}) {
  const { loading, failed, retry } = useStudentDetail(student.id);
  const cycle = cycles.find((a) => assignmentPeriod(a).startsOn <= today);
  const entries = (student.workoutEntries ?? []).filter(
    (e) =>
      cycle &&
      e.completed &&
      e.assignmentId === cycle.id &&
      e.assignmentCreatedAt === cycle.createdAt,
  );
  const required = cycle?.snapshot.sessions.filter((s) => !s.optional) ?? [];
  const done = new Set(entries.map((e) => e.sessionId));
  const efforts = entries.flatMap((e) => (e.rpe ? [e.rpe] : []));
  const lastDone = entries
    .map((e) => e.performedOn ?? e.updatedAt.slice(0, 10))
    .toSorted()
    .at(-1);
  const feedback = cycles
    .map((a) => ({ a, f: feedbackFor(student, a) }))
    .find((x) => x.f);
  const until = new Date(`${today}T12:00:00Z`);
  until.setUTCDate(until.getUTCDate() + raceWeeks * 7);
  const races = (student.races ?? [])
    .filter(
      (r) => r.date >= today && r.date <= until.toISOString().slice(0, 10),
    )
    .toSorted((a, b) => a.date.localeCompare(b.date));
  return (
    <section
      aria-labelledby="briefing-heading"
      className="rounded-2xl border bg-card p-4"
    >
      <h2 id="briefing-heading" className="text-sm font-semibold">
        {title}
      </h2>
      {loading ? (
        <p role="status" className="mt-2 text-sm text-muted-foreground">
          Caricamento di allenamenti e feedback…
        </p>
      ) : failed ? (
        <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
          <p role="status">Allenamenti e feedback non disponibili.</p>
          <Button type="button" size="sm" variant="outline" onClick={retry}>
            Riprova
          </Button>
        </div>
      ) : (
        <div className="mt-3 space-y-4 text-sm">
          <div>
            <h3 className="text-xs font-medium text-muted-foreground">
              Allenamenti
            </h3>
            {cycle ? (
              <p className="mt-1">
                <span className="font-medium tabular-nums">
                  {required.filter((s) => done.has(s.id)).length} di{" "}
                  {required.length}
                </span>{" "}
                sessioni fatte in «{cycle.snapshot.title}»
                {efforts.length > 0 &&
                  ` · RPE medio ${(efforts.reduce((a, b) => a + b, 0) / efforts.length).toLocaleString("it-IT", { maximumFractionDigits: 1 })}`}
                {lastDone && ` · l’ultima il ${formatDate(lastDone)}`}
              </p>
            ) : (
              <p className="mt-1 text-muted-foreground">
                Nessun ciclo iniziato.
              </p>
            )}
          </div>
          <div>
            <h3 className="text-xs font-medium text-muted-foreground">
              Ultimo feedback di fine ciclo
            </h3>
            {feedback?.f ? (
              <div className="mt-1 space-y-1">
                <p>
                  <span className="font-medium">
                    {overallRatings[
                      feedback.f.rating as keyof typeof overallRatings
                    ] ?? feedback.f.rating}
                  </span>
                  {" · "}sessioni{" "}
                  {sessionLengths[feedback.f.sessionLength].toLowerCase()}
                  {" · "}
                  {feedback.f.sessionsPerWeek} a settimana
                </p>
                <p className="text-xs text-muted-foreground">
                  {feedback.a.snapshot.title} · inviato il{" "}
                  {formatDate(feedback.f.submittedAt.slice(0, 10))}
                </p>
                {feedback.f.changes && (
                  <p className="whitespace-pre-line">
                    <span className="text-muted-foreground">Da cambiare: </span>
                    {feedback.f.changes}
                  </p>
                )}
                {feedback.f.notes && (
                  <p className="whitespace-pre-line">
                    <span className="text-muted-foreground">Note: </span>
                    {feedback.f.notes}
                  </p>
                )}
              </div>
            ) : (
              <p className="mt-1 text-muted-foreground">
                Nessun questionario di fine ciclo.
              </p>
            )}
          </div>
          <div>
            <h3 className="text-xs font-medium text-muted-foreground">
              Gare nelle prossime {raceWeeks} settimane
            </h3>
            {races.length ? (
              <ul className="mt-1 space-y-1">
                {races.map((r) => (
                  <li key={r.id}>
                    <span className="font-medium">{r.name}</span>
                    <span className="text-muted-foreground">
                      {" · "}
                      {formatDay(r.date)}
                      {r.location ? ` · ${r.location}` : ""} · tra{" "}
                      {daysUntil(today, r.date)} giorni
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-1 text-muted-foreground">Nessuna gara.</p>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
