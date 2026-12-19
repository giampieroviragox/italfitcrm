"use client";

import Link from "next/link";
import { useState } from "react";
import { PageHeading } from "@/components/page-heading";
import { Button } from "@/components/ui/button";
import { SelectControl } from "@/components/ui/select-control";
import { ConfirmDialog } from "./confirm-dialog";
import { romeLocal } from "./fitness-logic";
import { weekLabel } from "./lesson-email";
import {
  bookingPriorities,
  isBookingPriority,
  lessonOpeningsOf,
  openingDelay,
  openingRecipients,
  openingTimes,
  openingWeeks,
  venueStudents,
  type OpeningsCommand,
} from "./lesson-openings";
import type { LessonVenue } from "./lesson-wallet";
import { normalize, type CrmStudent } from "./model";
import { StatusPill } from "./status-pill";
import { studentAccessLabel } from "./student-access";
import { updateLessonOpenings, useCrm } from "./store";
import { trainingVenues } from "./training-venues";
import { Field, FormError, LocalNotice, control } from "./ui";
import { useClock } from "./use-clock";

const venues = Object.keys(trainingVenues) as LessonVenue[];
/** «18:15» for a turn, from the time of the opening. */
const plus = (time: string, minutes: number) => {
  const total =
    Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5)) + minutes;
  return `${String(Math.floor(total / 60) % 24).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
};

function useOpenings() {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const run = async (command: OpeningsCommand) => {
    if (pending) return false;
    setPending(true);
    setError("");
    try {
      await updateLessonOpenings(command);
      return true;
    } catch (e) {
      setError((e as Error).message);
      return false;
    } finally {
      setPending(false);
    }
  };
  return { pending, error, run };
}

/** This week and the next: open or not, with the button to open them now. */
export function OpeningWeeks({ onlyClosed = false }: { onlyClosed?: boolean }) {
  const state = useCrm();
  const now = useClock();
  const { pending, error, run } = useOpenings();
  const [asking, setAsking] = useState<{ week: string; venue: LessonVenue }>();
  const settings = lessonOpeningsOf(state);
  if (!settings.enabled) return null;
  const weeks = openingWeeks(state, new Date(now)).filter(
    (w) => !onlyClosed || !w.opened,
  );
  if (!weeks.length)
    return onlyClosed ? null : (
      <p className="rounded-xl border border-dashed px-4 py-5 text-center text-sm text-muted-foreground">
        Nessuna disponibilità pubblicata per questa settimana e la prossima.
      </p>
    );
  const recipients = asking ? openingRecipients(state, asking.venue).length : 0;
  return (
    <div className={onlyClosed ? "mb-5" : ""}>
      <FormError message={error} />
      <ul className="divide-y rounded-2xl border bg-card">
        {weeks.map(({ week, venue, slots, opened }) => {
          const from = opened && Date.parse(opened.opensAt);
          const all = from && from + openingDelay(undefined) * 60_000;
          return (
            <li
              key={`${week}-${venue}`}
              className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3"
            >
              <div className="min-w-0">
                <p className="text-sm font-semibold">
                  {trainingVenues[venue]} · {weekLabel(week)}
                </p>
                <p className="text-sm text-muted-foreground">
                  {slots} {slots === 1 ? "fascia" : "fasce"} da prenotare
                  {opened && opened.recipients > 0
                    ? ` · email a ${opened.recipients} ${opened.recipients === 1 ? "studente" : "studenti"}`
                    : ""}
                </p>
              </div>
              {opened ? (
                <StatusPill tone={all && all <= now ? "green" : "sky"}>
                  {from! > now
                    ? `Apre alle ${romeLocal(opened.opensAt).slice(11)}`
                    : all! > now
                      ? "Aperta per priorità"
                      : "Aperta a tutti"}
                </StatusPill>
              ) : (
                <span className="flex flex-wrap items-center gap-2">
                  <StatusPill tone="amber">Iscrizioni chiuse</StatusPill>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={pending}
                    onClick={() => setAsking({ week, venue })}
                  >
                    Apri ora
                  </Button>
                </span>
              )}
            </li>
          );
        })}
      </ul>
      <ConfirmDialog
        open={Boolean(asking)}
        busy={pending}
        error={error}
        title="Aprire le iscrizioni adesso?"
        description={
          asking
            ? `${trainingVenues[asking.venue]}, settimana ${weekLabel(asking.week)}. Parte subito la priorità 1, poi le altre ogni 15 minuti e tutti dopo un’ora. ${recipients} ${recipients === 1 ? "studente riceve" : "studenti ricevono"} l’email al proprio turno. Controlla di aver pubblicato tutte le fasce.`
            : ""
        }
        confirmLabel="Apri e invia le email"
        onCancel={() => setAsking(undefined)}
        onConfirm={() => {
          if (asking)
            void run({ action: "open", ...asking }).then(
              (done) => done && setAsking(undefined),
            );
        }}
      />
    </div>
  );
}

function PriorityRow({ student }: { student: CrmStudent }) {
  const { pending, error, run } = useOpenings();
  const name = `${student.firstName} ${student.lastName}`;
  const active = student.access?.status === "active";
  return (
    <li className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-2.5">
      <div className="min-w-0">
        <Link
          href={`/admin/studenti/${encodeURIComponent(student.id)}`}
          className="text-sm font-medium hover:underline"
        >
          {name}
        </Link>
        {!active && (
          <p className="text-xs text-muted-foreground">
            {studentAccessLabel(student)}: non riceve l’email
          </p>
        )}
        <FormError message={error} />
      </div>
      <SelectControl
        className={`${control} w-40`}
        aria-label={`Priorità di ${name}`}
        disabled={pending}
        value={String(student.bookingPriority ?? "")}
        onChange={(e) => {
          const next = Number(e.target.value);
          void run({
            action: "priority",
            studentId: student.id,
            priority: isBookingPriority(next) ? next : null,
          });
        }}
      >
        <option value="">Nessuna</option>
        {bookingPriorities.map((p) => (
          <option key={p} value={p}>
            Priorità {p}
          </option>
        ))}
      </SelectControl>
    </li>
  );
}

/** Weekly opening of the group lessons and the priority of each student. */
export function LessonOpeningsPage() {
  const state = useCrm();
  const settings = lessonOpeningsOf(state);
  const { pending, error, run } = useOpenings();
  const [venue, setVenue] = useState<LessonVenue>("milano");
  const [query, setQuery] = useState("");
  const [confirming, setConfirming] = useState(false);
  const everyone = venueStudents(state, venue).toSorted(
    (a, b) =>
      (a.bookingPriority ?? 9) - (b.bookingPriority ?? 9) ||
      a.lastName.localeCompare(b.lastName, "it") ||
      a.firstName.localeCompare(b.firstName, "it"),
  );
  const students = everyone.filter((s) =>
    normalize(`${s.firstName} ${s.lastName} ${s.firstName}`).includes(
      normalize(query),
    ),
  );
  // With the last turn an hour later and the 12-hour rule, early Monday is lost.
  const lastTurn = plus(settings.time, openingDelay(undefined));
  const firstMonday = plus(lastTurn, 12 * 60);
  return (
    <>
      <PageHeading
        title="Iscrizioni"
        description="Ogni domenica si aprono le lezioni di gruppo della settimana dopo: chi ha la priorità si iscrive per primo."
        action={
          <Button asChild variant="outline">
            <Link href="/admin/lezioni">Torna al calendario</Link>
          </Button>
        }
      />
      <LocalNotice />
      <div className="space-y-10">
        <section className="space-y-4">
          <div className="max-w-2xl">
            <h2 className="text-lg font-semibold">Apertura della domenica</h2>
            <p className="text-sm text-muted-foreground">
              Pubblica le disponibilità almeno due ore prima dell’orario scelto.
              Le email partono da sole, divise per sede. Se pubblichi più tardi,
              apri tu la settimana con «Apri ora».
            </p>
          </div>
          <FormError message={error} />
          <div className="flex flex-wrap items-end gap-3 rounded-2xl border bg-card p-4 sm:p-5">
            <div className="w-40">
              <Field label="Domenica alle">
                <SelectControl
                  className={control}
                  value={settings.time}
                  disabled={pending}
                  onChange={(e) =>
                    void run({
                      action: "settings",
                      enabled: settings.enabled,
                      time: e.target.value,
                    })
                  }
                >
                  {openingTimes.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </SelectControl>
              </Field>
            </div>
            <Button
              variant={settings.enabled ? "outline" : "default"}
              disabled={pending}
              onClick={() => setConfirming(true)}
            >
              {settings.enabled ? "Disattiva" : "Attiva l’apertura settimanale"}
            </Button>
            <StatusPill tone={settings.enabled ? "green" : "muted"}>
              {settings.enabled ? "Attiva" : "Non attiva"}
            </StatusPill>
          </div>
          <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-2xl border bg-border sm:grid-cols-5">
            {[...bookingPriorities, undefined].map((p) => (
              <div key={p ?? "all"} className="bg-card px-4 py-3">
                <dt className="text-sm text-muted-foreground">
                  {p ? `Priorità ${p}` : "Tutti gli altri"}
                </dt>
                <dd className="text-base font-semibold tabular-nums">
                  dalle {plus(settings.time, openingDelay(p))}
                </dd>
              </div>
            ))}
          </dl>
          {Number(firstMonday.slice(0, 2)) >= 6 && (
            <p className="text-sm text-muted-foreground">
              Le iscrizioni chiudono 12 ore prima di ogni lezione: per le
              lezioni di lunedì fino alle {firstMonday} chi non ha priorità
              trova le iscrizioni già chiuse. Se ne hai, scegli un orario prima.
            </p>
          )}
          <OpeningWeeks />
        </section>
        <section className="space-y-4">
          <div className="max-w-2xl">
            <h2 className="text-lg font-semibold">Priorità degli studenti</h2>
            <p className="text-sm text-muted-foreground">
              Lo studente vede solo a che ora può iscriversi, non la sua
              priorità.
            </p>
          </div>
          <div className="flex flex-wrap items-end gap-3">
            <div className="w-40">
              <Field label="Sede">
                <SelectControl
                  className={control}
                  value={venue}
                  onChange={(e) =>
                    setVenue(e.target.value === "monza" ? "monza" : "milano")
                  }
                >
                  {venues.map((v) => (
                    <option key={v} value={v}>
                      {trainingVenues[v]}
                    </option>
                  ))}
                </SelectControl>
              </Field>
            </div>
            <div className="min-w-0 flex-1 basis-52 sm:max-w-xs">
              <Field label="Cerca">
                <input
                  type="search"
                  className={control}
                  placeholder="Nome o cognome"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                />
              </Field>
            </div>
          </div>
          {students.length ? (
            <ul className="divide-y rounded-2xl border bg-card">
              {students.map((s) => (
                <PriorityRow key={s.id} student={s} />
              ))}
            </ul>
          ) : (
            <p className="rounded-xl border border-dashed px-4 py-6 text-center text-sm text-muted-foreground">
              {everyone.length
                ? "Nessun risultato."
                : `Nessuno studente con lezioni in sede e ${trainingVenues[venue]} come sede principale.`}
            </p>
          )}
        </section>
      </div>
      <ConfirmDialog
        open={confirming}
        busy={pending}
        error={error}
        title={
          settings.enabled
            ? "Disattivare l’apertura settimanale?"
            : "Attivare l’apertura settimanale?"
        }
        description={
          settings.enabled
            ? "Tutte le fasce pubblicate tornano prenotabili subito e le email della domenica si fermano. Le priorità restano salvate."
            : "Da adesso gli studenti prenotano da soli solo le settimane aperte: quella in corso resta aperta, le prossime si aprono la domenica con le email. Le iscrizioni già fatte restano."
        }
        confirmLabel={settings.enabled ? "Disattiva" : "Attiva"}
        onCancel={() => setConfirming(false)}
        onConfirm={() =>
          void run({
            action: "settings",
            enabled: !settings.enabled,
            time: settings.time,
          }).then((done) => done && setConfirming(false))
        }
      />
    </>
  );
}

/** In the calendar: weeks with periods whose bookings are still closed. */
export function ClosedWeeksNotice() {
  return <OpeningWeeks onlyClosed />;
}
