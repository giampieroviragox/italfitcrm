"use client";
import { useState } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SelectControl } from "@/components/ui/select-control";
import { DatePicker, TimePicker } from "@/components/ui/date-time-picker";
import { ConfirmDialog } from "./confirm-dialog";
import { romeToIso, todayRome } from "./fitness-logic";
import {
  canUseLessonCredit,
  creditExpired,
  lessonPrice,
  lessonVenues,
  paidAmount,
  remainingCredit,
  type LessonCharge,
  type LessonCredit,
  type LessonVenue,
  type LessonWallet,
  type WalletCommand,
} from "./lesson-wallet";
import { euro, hours, units } from "./money";
import { Field, FormError, control } from "./ui";

type Submit = (command: WalletCommand, onSuccess: () => void) => Promise<void>;

const ownPrice = "price";

/**
 * Adds a lesson already held: day, venue and how it is paid. With hours left
 * in a pack it uses the pack, otherwise it is an amount to pay.
 */
export function AddLesson({
  wallet,
  studentId,
  pending,
  submit,
}: {
  wallet: LessonWallet;
  studentId: string;
  pending: boolean;
  submit: Submit;
}) {
  const today = todayRome();
  const [open, setOpen] = useState(false);
  const [date, setDate] = useState(today);
  const [time, setTime] = useState("");
  const [minutes, setMinutes] = useState(60);
  const [venue, setVenue] = useState<LessonVenue>("milano");
  const [people, setPeople] = useState(1);
  const [chosen, setChosen] = useState("");
  const [error, setError] = useState("");
  if (!open)
    return (
      <Button size="sm" onClick={() => setOpen(true)}>
        <Plus className="size-4" />
        Aggiungi lezione
      </Button>
    );
  const credits = wallet.credits
    .filter((c) => canUseLessonCredit(wallet, c, venue, people, minutes))
    .toSorted(
      (a, b) => Number(creditExpired(a, date)) - Number(creditExpired(b, date)),
    );
  const credit =
    chosen === ownPrice
      ? undefined
      : (credits.find((c) => c.id === chosen) ?? credits[0]);
  const listPrice = lessonPrice(venue, people, minutes);
  const close = () => {
    setOpen(false);
    setDate(today);
    setTime("");
    setMinutes(60);
    setPeople(1);
    setChosen("");
    setError("");
  };
  return (
    <form
      className="w-full rounded-2xl border bg-card p-4 sm:p-5"
      onSubmit={(event) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        let startsAt;
        try {
          // Without a time: now for today, midday for a past day.
          startsAt =
            !time && date === today
              ? new Date().toISOString()
              : romeToIso(`${date}T${time || "12:00"}`);
        } catch (e) {
          return setError((e as Error).message);
        }
        setError("");
        void submit(
          {
            action: "record",
            studentId,
            lesson: {
              title: people > 1 ? "Lezione di gruppo" : "Lezione individuale",
              startsAt,
              minutes,
              venue,
              participants: people,
            },
            ...(credit
              ? { creditId: credit.id }
              : {
                  manualPrice: Math.round(Number(data.get("price")) * 100),
                }),
          },
          close,
        );
      }}
    >
      <fieldset disabled={pending} className="min-w-0 space-y-3">
        <legend className="sr-only">Aggiungi lezione</legend>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Data">
            <DatePicker required max={today} value={date} onChange={setDate} />
          </Field>
          <Field label="Sede">
            <SelectControl
              className={control}
              value={venue}
              onChange={(e) =>
                setVenue(e.target.value === "monza" ? "monza" : "milano")
              }
            >
              {Object.entries(lessonVenues).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </SelectControl>
          </Field>
          <Field label="Come si paga">
            <SelectControl
              className={control}
              value={credit?.id ?? ownPrice}
              onChange={(e) => setChosen(e.target.value)}
            >
              {credits.map((c) => (
                <option key={c.id} value={c.id}>
                  Dal pacchetto · restano{" "}
                  {units(remainingCredit(wallet, c), c.unit)}
                  {creditExpired(c, date) ? " · scaduto" : ""}
                </option>
              ))}
              <option value={ownPrice}>A parte, con un prezzo</option>
            </SelectControl>
          </Field>
          {!credit && (
            <Field label="Prezzo (€)">
              <input
                key={listPrice}
                className={control}
                name="price"
                type="number"
                required
                min="0"
                max="100000"
                step="0.01"
                defaultValue={listPrice === undefined ? "" : listPrice / 100}
              />
            </Field>
          )}
        </div>
        <details className="text-sm">
          <summary className="cursor-pointer text-muted-foreground">
            Altri dettagli: ora, durata, quante persone
          </summary>
          <div className="mt-3 grid gap-3 sm:grid-cols-3">
            <Field label="Ora">
              <TimePicker value={time} onChange={setTime} />
            </Field>
            <Field label="Durata">
              <SelectControl
                className={control}
                value={String(minutes)}
                onChange={(e) => setMinutes(Number(e.target.value))}
              >
                {[30, 45, 60, 90, 120].map((m) => (
                  <option key={m} value={m}>
                    {hours(m)}
                  </option>
                ))}
              </SelectControl>
            </Field>
            <Field label="Persone">
              <input
                className={control}
                type="number"
                min="1"
                max="200"
                value={people}
                onChange={(e) =>
                  setPeople(Math.max(1, Math.round(Number(e.target.value))))
                }
              />
            </Field>
          </div>
        </details>
        <FormError message={error} />
        <div className="flex gap-2">
          <Button type="submit" size="sm">
            Aggiungi
          </Button>
          <Button type="button" variant="outline" size="sm" onClick={close}>
            Annulla
          </Button>
        </div>
      </fieldset>
    </form>
  );
}

/** Takes one lesson away from a student's history or changes how it is paid. */
export function LessonChargeEditor({
  wallet,
  lesson,
  studentId,
  pending,
  submit,
}: {
  wallet: LessonWallet;
  lesson: LessonCharge;
  studentId: string;
  pending: boolean;
  submit: Submit;
}) {
  const [mode, setMode] = useState<"edit" | "remove" | null>(null);
  const [creditId, setCreditId] = useState(lesson.creditId ?? "");
  const collected = paidAmount(lesson);
  const send = (
    change: Extract<WalletCommand, { action: "lesson" }>["change"],
  ) =>
    void submit(
      { action: "lesson", studentId, lessonId: lesson.id, change },
      () => setMode(null),
    );
  if (mode !== "edit")
    return (
      <div className="flex gap-1">
        <Button
          type="button"
          size="sm"
          variant="ghost"
          aria-label={`Modifica ${lesson.title}`}
          onClick={() => {
            setCreditId(lesson.creditId ?? "");
            setMode("edit");
          }}
        >
          Modifica
        </Button>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          aria-label={`Archivia ${lesson.title}`}
          onClick={() => setMode("remove")}
        >
          Archivia
        </Button>
        <ConfirmDialog
          open={mode === "remove"}
          busy={pending}
          title="Archiviare questa lezione?"
          description={
            lesson.creditId
              ? `La lezione esce dallo storico e ${units(
                  wallet.credits.find((c) => c.id === lesson.creditId)?.unit ===
                    "lessons"
                    ? 1
                    : lesson.minutes,
                  wallet.credits.find((c) => c.id === lesson.creditId)?.unit ??
                    "minutes",
                )} ${lesson.minutes > 60 ? "tornano" : "torna"} nel pacchetto. Puoi ripristinarla da «Archiviati».`
              : collected
                ? `La lezione esce dallo storico. I ${euro(collected)} già incassati restano come acconto dello studente. Puoi ripristinarla da «Archiviati».`
                : `La lezione esce dallo storico e ${euro(lesson.price)} non sono più da pagare. Puoi ripristinarla da «Archiviati».`
          }
          confirmLabel="Archivia lezione"
          onCancel={() => setMode(null)}
          onConfirm={() => send({ to: "removed" })}
        />
      </div>
    );
  // The hour this lesson already takes is free while it is being corrected.
  const free = {
    ...wallet,
    lessons: wallet.lessons.filter((l) => l !== lesson),
  };
  const credits = wallet.credits.filter(
    (c) =>
      remainingCredit(free, c) >= (c.unit === "minutes" ? lesson.minutes : 1),
  );
  const price = lesson.creditId
    ? lessonPrice(lesson.venue, lesson.participants, lesson.minutes)
    : lesson.price;
  return (
    <form
      className="w-full rounded-lg border bg-card p-3"
      onSubmit={(event) => {
        event.preventDefault();
        const value = new FormData(event.currentTarget).get("price");
        send(
          creditId
            ? { to: "pack", creditId }
            : { to: "price", price: Math.round(Number(value) * 100) },
        );
      }}
    >
      <fieldset disabled={pending} className="min-w-0 space-y-3">
        <legend className="sr-only">Modifica {lesson.title}</legend>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Come si paga">
            <SelectControl
              className={control}
              value={creditId}
              onChange={(e) => setCreditId(e.target.value)}
            >
              <option value="">A parte, con un prezzo</option>
              {credits.map((c) => (
                <option key={c.id} value={c.id}>
                  Dal pacchetto · restano{" "}
                  {units(remainingCredit(free, c), c.unit)}
                  {creditExpired(c, lesson.startsAt) ? " · scaduto" : ""}
                </option>
              ))}
            </SelectControl>
          </Field>
          {!creditId && (
            <Field label="Prezzo (€)">
              <input
                className={control}
                name="price"
                type="number"
                required
                min="0"
                max="100000"
                step="0.01"
                defaultValue={price === undefined ? "" : price / 100}
              />
            </Field>
          )}
        </div>
        <div className="flex gap-2">
          <Button type="submit" size="sm">
            Salva
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => setMode(null)}
          >
            Annulla
          </Button>
        </div>
      </fieldset>
    </form>
  );
}

/** Adds or takes away hours (or lessons) of a pack, always with a reason. */
export function CreditAdjuster({
  wallet,
  credit,
  studentId,
  pending,
  submit,
}: {
  wallet: LessonWallet;
  credit: LessonCredit;
  studentId: string;
  pending: boolean;
  submit: Submit;
}) {
  const [open, setOpen] = useState(false);
  const [adding, setAdding] = useState(true);
  const scale = credit.unit === "minutes" ? 60 : 1;
  const name = credit.unit === "minutes" ? "ore" : "lezioni";
  if (!open)
    return (
      <Button
        type="button"
        size="sm"
        variant="outline"
        onClick={() => setOpen(true)}
      >
        Aggiungi o togli {name}
      </Button>
    );
  return (
    <form
      className="w-full rounded-lg border bg-card p-3"
      onSubmit={(event) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        const amount = Math.round(Number(data.get("amount")) * scale);
        void submit(
          {
            action: "adjust",
            studentId,
            creditId: credit.id,
            amount: adding ? amount : -amount,
            reason: String(data.get("reason")),
          },
          () => setOpen(false),
        );
      }}
    >
      <fieldset disabled={pending} className="min-w-0 space-y-3">
        <legend className="sr-only">Correggi {credit.name}</legend>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Correzione">
            <SelectControl
              className={control}
              value={adding ? "add" : "remove"}
              onChange={(e) => setAdding(e.target.value === "add")}
            >
              <option value="add">Aggiungi</option>
              <option value="remove">Togli</option>
            </SelectControl>
          </Field>
          <Field label={credit.unit === "minutes" ? "Ore" : "Lezioni"}>
            <input
              className={control}
              name="amount"
              type="number"
              required
              min={credit.unit === "minutes" ? 0.25 : 1}
              max={
                adding
                  ? 1000
                  : Math.max(0, remainingCredit(wallet, credit) / scale)
              }
              step={credit.unit === "minutes" ? 0.25 : 1}
              defaultValue={1}
            />
          </Field>
        </div>
        <Field label="Motivo" hint="Lo vede anche lo studente.">
          <input
            className={control}
            name="reason"
            required
            maxLength={300}
            placeholder="Es. aveva avvisato su WhatsApp"
          />
        </Field>
        <div className="flex gap-2">
          <Button type="submit" size="sm">
            Salva
          </Button>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() => setOpen(false)}
          >
            Annulla
          </Button>
        </div>
      </fieldset>
    </form>
  );
}
