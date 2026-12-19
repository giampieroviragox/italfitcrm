"use client";
import { useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { SelectControl } from "@/components/ui/select-control";
import { useClock } from "./use-clock";
import { updateCrm, useCrm } from "./store";
import { control, Field, FormError } from "./ui";
import {
  availabilityCapacity,
  availabilityDurationMinutes,
  type AvailabilitySlot,
} from "./availability";
import {
  availabilityLessonId,
  availabilityLessons,
  withPublishedAvailability,
} from "./availability-lessons";
import { bookableStudents, staffBooking } from "./lesson-booking";
import { NewStudentButton } from "./lesson-students";
import { normalize } from "./model";
import type { LessonVenue } from "./lesson-wallet";
import { WaitlistView } from "./waitlist-view";
import { trainingVenues } from "./training-venues";

/**
 * Who is enrolled in a published period, and a way to enrol a student who
 * did not book by themselves. Each place taken is one place less.
 */
export function SlotRoster({
  adminId,
  slot,
  venue,
}: {
  adminId: string;
  slot: AvailabilitySlot;
  venue?: LessonVenue;
}) {
  const state = useCrm(),
    now = useClock();
  const [studentId, setStudentId] = useState(""),
    [query, setQuery] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const id = availabilityLessonId(
    adminId,
    new Date(Date.parse(slot.start)).toISOString(),
    availabilityDurationMinutes(slot),
  );
  const saved = state.lessons?.find((lesson) => lesson.id === id);
  const lesson = saved
    ? withPublishedAvailability(state, saved)
    : availabilityLessons(state, now).find((item) => item.id === id);
  const enrolled = (state.bookings ?? []).filter(
    (b) => b.lessonId === id && !b.cancelled,
  );
  const capacity = availabilityCapacity(slot);
  const free = Math.max(0, capacity - enrolled.length);
  const venueChanged = venue !== slot.venue;
  const closed =
    !venue ||
    venueChanged ||
    !lesson ||
    lesson.cancelled ||
    Boolean(lesson.settlement) ||
    free === 0;
  const candidates =
    lesson && venue
      ? bookableStudents(
          state,
          lesson,
          enrolled.map((b) => b.studentId),
          venue,
        )
      : [];
  const search = normalize(query);
  const matches = candidates
    .filter((student) =>
      [
        `${student.firstName} ${student.lastName}`,
        `${student.lastName} ${student.firstName}`,
        student.email,
      ].some((value) => normalize(value).includes(search)),
    )
    .sort(
      (a, b) =>
        a.lastName.localeCompare(b.lastName, "it") ||
        a.firstName.localeCompare(b.firstName, "it"),
    );
  const selected = matches.some((s) => s.id === studentId) ? studentId : "";
  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError("");
    try {
      await fn();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const enrol = (student: string) =>
    run(async () => {
      await updateCrm((s) => staffBooking(s, id, student, false));
      setStudentId("");
      setQuery("");
    });
  const name = (student: string) => {
    const s = state.students.find((x) => x.id === student);
    return s ? `${s.firstName} ${s.lastName}`.trim() : "Studente";
  };
  return (
    <section className="mt-6 border-t pt-5" aria-label="Iscritti alla fascia">
      <div className="mb-3 flex items-baseline justify-between gap-3">
        <h3 className="text-sm font-semibold">Iscritti</h3>
        <p className="text-xs text-muted-foreground tabular-nums">
          {enrolled.length} / {capacity}{" "}
          {free === 0 ? "· al completo" : `· ${free} liberi`}
        </p>
      </div>
      {enrolled.length > 0 ? (
        <ul className="mb-4 divide-y rounded-xl border px-4">
          {enrolled.map((b) => (
            <li
              key={b.id}
              className="flex items-center justify-between gap-3 py-2.5"
            >
              <Link
                href={`/admin/studenti/${encodeURIComponent(b.studentId)}`}
                className="text-sm hover:underline"
              >
                {name(b.studentId)}
              </Link>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                disabled={busy || Boolean(lesson?.settlement)}
                onClick={() =>
                  run(async () => {
                    await updateCrm((s) =>
                      staffBooking(s, id, b.studentId, true),
                    );
                  })
                }
              >
                Rimuovi
              </Button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mb-4 rounded-xl border border-dashed px-4 py-4 text-center text-sm text-muted-foreground">
          Nessuno studente iscritto.
        </p>
      )}
      <div className="mb-4">
        <WaitlistView
          lessonId={id}
          full={free === 0}
          closed={
            !lesson ||
            lesson.cancelled ||
            Boolean(lesson.settlement) ||
            Date.parse(lesson.startsAt) <= now
          }
        />
      </div>
      {!lesson && (
        <p className="text-xs text-muted-foreground">
          Questa fascia si sovrappone a un’altra lezione: non si può iscrivere
          nessuno finché l’orario è occupato.
        </p>
      )}
      {lesson && !venue && (
        <p className="text-sm text-muted-foreground">
          Scegli Milano o Monza per trovare gli studenti della sede.
        </p>
      )}
      {lesson && venue && (
        <div className="space-y-3">
          {venueChanged && (
            <p className="text-sm text-muted-foreground">
              Salva la nuova sede nel calendario per iscrivere gli studenti.
            </p>
          )}
          {candidates.length === 0 && free > 0 && (
            <p className="text-sm text-muted-foreground">
              Nessuno studente abilitato per {trainingVenues[venue]}. Controlla
              la Sede principale nella scheda studente.
            </p>
          )}
          {candidates.length > 0 && (
            <Field label={`Cerca studenti a ${trainingVenues[venue]}`}>
              <input
                type="search"
                className={control}
                placeholder="Nome, cognome o email"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setStudentId("");
                }}
              />
            </Field>
          )}
          <div className="flex flex-wrap items-end gap-2">
            <div className="min-w-0 flex-1 basis-48">
              <Field label="Iscrivi uno studente">
                <SelectControl
                  className={control}
                  value={selected}
                  disabled={busy || !matches.length || free === 0}
                  onChange={(e) => setStudentId(e.target.value)}
                >
                  <option value="">
                    {free === 0
                      ? "Posti esauriti"
                      : matches.length
                        ? "Scegli uno studente…"
                        : query.trim()
                          ? "Nessun risultato"
                          : "Nessuno studente disponibile"}
                  </option>
                  {matches.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.firstName} {s.lastName}
                    </option>
                  ))}
                </SelectControl>
              </Field>
            </div>
            <Button
              type="button"
              disabled={closed || busy || !selected}
              onClick={() => void enrol(selected)}
            >
              Iscrivi
            </Button>
            {!closed && (
              <NewStudentButton
                venue={venue}
                onCreated={(id) => {
                  setQuery("");
                  setStudentId(id);
                }}
              />
            )}
          </div>
        </div>
      )}
      <FormError message={error} />
    </section>
  );
}
