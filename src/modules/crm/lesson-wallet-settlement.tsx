"use client";

import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import type { Lesson, LessonBooking } from "./fitness-model";
import type { CrmStudent } from "./model";
import {
  isGroupPeriod,
  lessonVenues,
  paidAmount,
  remainingCredit,
  usableCredits,
  venueOfLocation,
  type LessonVenue,
  type WalletCommand,
} from "./lesson-wallet";
import { LessonPriceField, StudentPackBalance } from "./lesson-billing";
import { euro, units } from "./lesson-wallet-view";
import { lessonPrice, priceListOf } from "./price-list";
import { updateLessonWallet, useCan, useCrm } from "./store";
import { Field, FormError, control } from "./ui";

/** One wallet command at a time, with its error. */
function useWalletSubmit() {
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const lock = useRef(false);
  const submit = async (command: WalletCommand) => {
    if (lock.current) return;
    lock.current = true;
    setPending(true);
    setError("");
    try {
      await updateLessonWallet(command);
      return true;
    } catch (error) {
      setError((error as Error).message);
    } finally {
      lock.current = false;
      setPending(false);
    }
  };
  return { error, pending, submit };
}

/** The charge each student got for a lesson, by student. */
const chargesOf = (lessonId: string, students: CrmStudent[]) =>
  new Map(
    students.flatMap((s) => {
      const charge = s.lessonWallet?.lessons.find((l) => l.id === lessonId);
      return charge ? [[s.id, charge] as const] : [];
    }),
  );

export function LessonWalletSettlement({
  lesson,
  bookings,
  students,
}: {
  lesson: Lesson;
  bookings: LessonBooking[];
  students: CrmStudent[];
}) {
  const managesPayments = useCan()("payments");
  const list = priceListOf(useCrm(), lesson.startsAt);
  const [venue, setVenue] = useState<LessonVenue | "">(
    venueOfLocation(lesson.location) ?? "",
  );
  // Everyone enrolled is expected to have come: the team unticks who did not.
  const [present, setPresent] = useState<Record<string, boolean>>({});
  const [correcting, setCorrecting] = useState(false);
  const planned = lesson.billing;
  // Undefined until chosen: the plan of the lesson, then the pack if there is one.
  const [from, setFrom] = useState<"pack" | "price" | undefined>(planned?.from);
  const [price, setPrice] = useState(
    planned?.from === "price" ? planned.price : undefined,
  );
  const [chosenCredit, setChosenCredit] = useState("");
  const { error, pending, submit } = useWalletSubmit();
  if (lesson.settlement && !correcting)
    return (
      <>
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border p-4">
          <p className="text-sm font-medium">
            {lesson.settlement.auto
              ? "Lezione contata in automatico"
              : "Consuntivo salvato"}{" "}
            · {lesson.settlement.participants}{" "}
            {lesson.settlement.participants === 1 ? "presente" : "presenti"} ·{" "}
            {lessonVenues[lesson.settlement.venue]}
          </p>
          {managesPayments && bookings.length > 0 && (
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                const charged = chargesOf(lesson.id, students);
                setPresent(
                  Object.fromEntries(
                    bookings.map((b) => [b.id, charged.has(b.studentId)]),
                  ),
                );
                // Start from how it was counted, not from the first plan.
                const first = [...charged.values()][0];
                setFrom(
                  first ? (first.creditId ? "pack" : "price") : planned?.from,
                );
                setPrice(first && !first.creditId ? first.price : undefined);
                setChosenCredit(first?.creditId ?? "");
                setCorrecting(true);
              }}
            >
              Correggi presenze
            </Button>
          )}
        </div>
        {managesPayments && (
          <LessonPayments lesson={lesson} students={students} />
        )}
      </>
    );
  if (!bookings.length) return null;

  const roster = bookings.map((booking) => ({
    booking,
    student: students.find((s) => s.id === booking.studentId),
    present: present[booking.id] ?? true,
  }));
  const attending = roster.filter((r) => r.present);
  const count = attending.length;
  const tariff = venue
    ? lessonPrice(list, venue, count, lesson.durationMinutes)
    : undefined;
  // Bookable periods with more people are at list price; with one person they
  // are individual, like the lessons added by the team.
  const own = !isGroupPeriod(lesson) || count === 1;
  const saved = attending[0]?.student?.lessonWallet;
  // While correcting, the hour taken by this lesson is available again.
  const wallet = saved && {
    ...saved,
    lessons: saved.lessons.filter((l) => l.id !== lesson.id),
  };
  const credits =
    own && count === 1 && venue
      ? usableCredits(wallet, venue, lesson.durationMinutes)
      : [];
  const usesPack = credits.length > 0 && from !== "price";
  const credit = usesPack
    ? (credits.find((c) => c.id === chosenCredit) ?? credits[0])
    : undefined;
  const asksPrice = count > 0 && venue && !credit;
  const custom = own || tariff === undefined ? price : undefined;
  const each = custom ?? tariff;
  // «A parte» chosen over a pack is sent as a price, so it is never in doubt.
  const manualPrice =
    custom ?? (own && managesPayments && !credit ? tariff : undefined);
  return (
    <form
      className="mt-5 space-y-3 rounded-xl border bg-card p-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (!venue) return;
        void submit({
          action: "settle",
          ...(correcting ? { correct: true } : {}),
          lessonId: lesson.id,
          venue,
          ...(!credit && manualPrice !== undefined ? { manualPrice } : {}),
          roster: roster.map((r) => ({
            bookingId: r.booking.id,
            present: r.present,
            ...(r.present && credit ? { creditId: credit.id } : {}),
          })),
        }).then((saved) => saved && setCorrecting(false));
      }}
    >
      <fieldset disabled={pending} className="min-w-0 space-y-3">
        <legend className="text-base font-semibold">
          {correcting ? "Correggi presenze e costi" : "Presenze e costi"}
        </legend>
        <p className="text-sm text-muted-foreground">
          {own
            ? "Togli la spunta a chi non è venuto. Con un solo presente la lezione può scalare dal suo pacchetto; con più persone si paga a parte, al prezzo che decidi."
            : "Togli la spunta a chi non è venuto. Le lezioni di gruppo si pagano a listino, in base alla sede e al numero dei presenti, e non scalano dai pacchetti."}{" "}
          {!correcting &&
            venueOfLocation(lesson.location) &&
            (credit || each !== undefined) &&
            "Se non fai nulla, stasera la lezione si conta da sola con tutti gli iscritti presenti."}
        </p>
        <Field label="Sede per la tariffa">
          <select
            className={control}
            required
            value={venue}
            onChange={(e) => setVenue(e.target.value as LessonVenue | "")}
          >
            <option value="">Seleziona la sede</option>
            <option value="milano">{lessonVenues.milano}</option>
            <option value="monza">{lessonVenues.monza}</option>
          </select>
        </Field>
        <ul className="divide-y rounded-lg border px-3">
          {roster.map(({ booking, student, present: attended }) => (
            <li
              key={booking.id}
              className="flex flex-wrap items-center justify-between gap-2 py-2"
            >
              <label className="flex min-h-9 items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={attended}
                  onChange={(e) =>
                    setPresent((old) => ({
                      ...old,
                      [booking.id]: e.target.checked,
                    }))
                  }
                />{" "}
                {student
                  ? `${student.firstName} ${student.lastName}`
                  : "Studente"}
              </label>
              {own && managesPayments && student && (
                <span className="text-sm text-muted-foreground">
                  <StudentPackBalance student={student} />
                </span>
              )}
            </li>
          ))}
        </ul>
        {credits.length > 0 && (
          <Field label="Come si paga">
            <select
              className={control}
              value={credit?.id ?? ""}
              onChange={(e) => {
                setFrom(e.target.value ? "pack" : "price");
                setChosenCredit(e.target.value);
              }}
            >
              {credits.map((c) => (
                <option key={c.id} value={c.id}>
                  Dal pacchetto {c.name} · residuo{" "}
                  {units(remainingCredit(wallet!, c), c.unit)}
                </option>
              ))}
              <option value="">A parte, con un prezzo</option>
            </select>
          </Field>
        )}
        {own && from === "pack" && count === 1 && !credits.length && (
          <p className="text-sm text-muted-foreground">
            {managesPayments
              ? "Era prevista dal pacchetto, ma nessun pacchetto copre questa lezione: si paga a parte."
              : "È prevista dal pacchetto: la chiude chi gestisce i pagamenti."}
          </p>
        )}
        {asksPrice && (own || tariff === undefined) && (
          <LessonPriceField
            required
            listPrice={tariff}
            value={price}
            onChange={setPrice}
          />
        )}
        <p className="text-sm font-medium">
          {count} {count === 1 ? "presente" : "presenti"}
          {credit
            ? ` · scala ${units(credit.unit === "minutes" ? lesson.durationMinutes : 1, credit.unit)} dal pacchetto`
            : count > 0 && each !== undefined
              ? ` · ${euro(each)} a persona`
              : ""}
        </p>
        <label className="flex min-h-9 items-center gap-2 text-sm">
          <input type="checkbox" required /> Confermo le presenze e gli
          addebiti.
        </label>
        <Button
          type="submit"
          size="sm"
          disabled={
            !managesPayments && own && planned?.from === "pack" && count === 1
          }
        >
          {correcting ? "Salva correzione" : "Conferma ora"}
        </Button>
        {correcting && (
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="ml-2"
            onClick={() => setCorrecting(false)}
          >
            Annulla
          </Button>
        )}
      </fieldset>
      <FormError message={error} />
    </form>
  );
}

/** Who attended a closed lesson and what is still to collect from each. */
function LessonPayments({
  lesson,
  students,
}: {
  lesson: Lesson;
  students: CrmStudent[];
}) {
  const rows = students.flatMap((student) => {
    const charge = student.lessonWallet?.lessons.find(
      (l) => l.id === lesson.id,
    );
    return charge ? [{ student, charge }] : [];
  });
  if (!rows.length) return null;
  return (
    <section className="mt-5">
      <h2 className="mb-2 text-sm font-medium text-muted-foreground">
        Pagamenti della lezione
      </h2>
      <ul className="divide-y rounded-xl border px-4">
        {rows.map(({ student, charge }) => {
          const pack = student.lessonWallet?.credits.find(
            (c) => c.id === charge.creditId,
          );
          const open = charge.price - paidAmount(charge);
          return (
            <li
              key={student.id}
              className="flex flex-wrap items-end justify-between gap-3 py-3 text-sm"
            >
              <div>
                <p className="font-medium">
                  {student.firstName} {student.lastName}
                </p>
                <p className="text-muted-foreground tabular-nums">
                  {charge.creditId
                    ? `Scalata da ${pack?.name ?? "un pacchetto"}${pack ? ` · restano ${units(remainingCredit(student.lessonWallet!, pack), pack.unit)}` : ""}`
                    : open > 0
                      ? `Da incassare ${euro(open)} su ${euro(charge.price)}`
                      : charge.price
                        ? `Pagata · ${euro(charge.price)}`
                        : "Gratuita"}
                </p>
              </div>
              {open > 0 && (
                <CollectForm
                  key={open}
                  studentId={student.id}
                  name={`${student.firstName} ${student.lastName}`}
                  lessonId={lesson.id}
                  open={open}
                />
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function CollectForm({
  studentId,
  name,
  lessonId,
  open,
}: {
  studentId: string;
  name: string;
  lessonId: string;
  open: number;
}) {
  const { error, pending, submit } = useWalletSubmit();
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        void submit({
          action: "payment",
          studentId,
          category: "lesson",
          targetId: lessonId,
          amount: Math.round(Number(data.get("amount")) * 100),
        });
      }}
    >
      <fieldset disabled={pending} className="flex items-end gap-2">
        <div className="w-28">
          <Field label="Importo (€)">
            <input
              className={control}
              name="amount"
              type="number"
              required
              min="0.01"
              max={open / 100}
              step="0.01"
              defaultValue={open / 100}
            />
          </Field>
        </div>
        <Button
          type="submit"
          size="sm"
          aria-label={`Registra incasso di ${name}`}
        >
          {pending ? "Salvataggio…" : "Registra incasso"}
        </Button>
      </fieldset>
      <FormError message={error} />
    </form>
  );
}
