"use client";

import { useRef, useState, type FormEvent } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  advanceAmount,
  creditExpired,
  creditTotal,
  defaultExpiry,
  isIndividualLesson,
  emptyWallet,
  milanoPrivateCredit,
  lessonVenues,
  paidAmount,
  remainingCredit,
  type LessonWallet,
  type WalletCommand,
} from "./lesson-wallet";
import { updateLessonWallet } from "./store";
import { ReceiptList } from "./receipts-view";
import { outstandingAmount } from "./lesson-wallet";
import { DatePicker } from "@/components/ui/date-time-picker";
import { todayRome } from "./fitness-logic";
import { formatDate } from "@/lib/format";
import { Field, FormError, control } from "./ui";

export { euro, hours, units } from "./money";
import { euro, hours, units } from "./money";
import {
  AddLesson,
  CreditAdjuster,
  LessonChargeEditor,
} from "./lesson-wallet-edits";
const date = (value: string) =>
  new Intl.DateTimeFormat("it-IT", {
    dateStyle: "medium",
    timeZone: "Europe/Rome",
  }).format(new Date(value));
export function LessonWalletView({
  wallet = emptyWallet,
  staff,
  only,
  booked,
}: {
  wallet?: LessonWallet;
  /** Taken from the packs by lessons booked and not counted yet. */
  booked?: { minutes: number; lessons: number };
  staff?: { studentId: string; archived: boolean };
  /** Shows one part only, as a section of the student profile. */
  only?: "lessons" | "payments";
}) {
  const show = (part: "lessons" | "payments") => !only || only === part;
  const [assigning, setAssigning] = useState(false);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [purchase, setPurchase] = useState("");
  const [expiry, setExpiry] = useState(() => defaultExpiry(new Date()));
  const [unit, setUnit] = useState<"minutes" | "lessons">("minutes");
  const [purchasedOn, setPurchasedOn] = useState(todayRome);
  const lock = useRef(false);
  const entries = [...wallet.credits, ...wallet.lessons];
  const advance = advanceAmount(wallet);
  const outstanding = outstandingAmount(wallet);
  const paid =
    entries.reduce((sum, item) => sum + paidAmount(item), 0) + advance;
  const minutes = wallet.lessons.reduce(
    (sum, lesson) => sum + lesson.minutes,
    0,
  );
  const charges = [
    ...wallet.credits.map((item) => ({
      item,
      category: "credit" as const,
      label: item.name,
    })),
    ...wallet.lessons.map((item) => ({
      item,
      category: "lesson" as const,
      label: `${item.title} · ${date(item.startsAt)}`,
    })),
  ].filter(({ item }) => item.price > paidAmount(item));
  const asyncSubmit = async (command: WalletCommand, onSuccess: () => void) => {
    if (lock.current) return;
    lock.current = true;
    setPending(true);
    setError("");
    try {
      await updateLessonWallet(command);
      onSuccess();
    } catch (error) {
      setError((error as Error).message);
    } finally {
      lock.current = false;
      setPending(false);
    }
  };
  const addCredit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!staff) return;
    const data = new FormData(event.currentTarget);
    const credit =
      purchase === "milano"
        ? milanoPrivateCredit
        : {
            name: String(data.get("name")),
            kind: "package" as const,
            quantity:
              Number(data.get("quantity")) * (unit === "minutes" ? 60 : 1),
            unit,
            price: Math.round(Number(data.get("price")) * 100),
            individual: true,
          };
    void asyncSubmit(
      {
        action: "credit",
        studentId: staff.studentId,
        credit: {
          ...credit,
          expiresAt: expiry,
          purchasedOn,
          paid: data.get("paid") === "on",
          usedBefore: Math.round(
            Number(data.get("usedBefore") || 0) *
              (credit.unit === "minutes" ? 60 : 1),
          ),
        },
      },
      () => {
        setAssigning(false);
        setPurchase("");
        setExpiry(defaultExpiry(new Date()));
        setPurchasedOn(todayRome());
      },
    );
  };
  return (
    <section id="wallet-lezioni" className="space-y-6">
      {!only && (
        <div>
          <h2 className="text-lg font-semibold">Pacchetti e lezioni</h2>
          <p className="text-sm text-muted-foreground">
            Le ore che ti restano, le lezioni fatte e quanto c’è da saldare.
          </p>
        </div>
      )}
      <dl className="grid grid-cols-3 gap-px overflow-hidden rounded-2xl border bg-border">
        {[
          {
            label: "Lezioni svolte",
            value: String(wallet.lessons.length),
            detail: hours(minutes),
          },
          { label: staff ? "Incassato" : "Pagato", value: euro(paid) },
          {
            label: "Da saldare",
            value: euro(outstanding),
            accent: outstanding > 0,
          },
        ].map(({ label, value, detail, accent }) => (
          <div
            key={label}
            className="min-w-0 bg-card px-3 py-3 sm:px-5 sm:py-4"
          >
            <dt className="text-[13px] text-muted-foreground">{label}</dt>
            <dd
              className={`mt-1 text-base font-semibold tracking-tight tabular-nums sm:text-lg ${accent ? "text-[var(--workspace-accent)]" : ""}`}
            >
              {value}
              {detail && (
                <span className="ml-1.5 text-xs font-normal text-muted-foreground">
                  {detail}
                </span>
              )}
            </dd>
          </div>
        ))}
      </dl>
      <FormError message={error} />
      {advance > 0 && (
        <p className="rounded-xl border bg-card p-3 text-sm">
          Acconto di <strong>{euro(advance)}</strong>: salda da solo le prossime
          voci
          {wallet.advances!.some((a) => a.for === "pack")
            ? " (la parte per un pacchetto aspetta che venga assegnato)"
            : ""}
          .
        </p>
      )}
      {show("payments") && staff && (wallet.receipts?.length ?? 0) > 0 && (
        <div className="space-y-2">
          <h2 className="text-base font-semibold">Ricevute dello studente</h2>
          <ReceiptList
            receipts={wallet.receipts ?? []}
            staff={{
              studentId: staff.studentId,
              outstanding: outstandingAmount(wallet),
            }}
          />
        </div>
      )}
      {show("lessons") && (
        <div className="space-y-3">
          <div className="flex min-h-9 flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold">Pacchetti</h2>
              {(booked?.minutes || booked?.lessons) && (
                <p className="text-sm text-muted-foreground">
                  Già prenotate:{" "}
                  {(["minutes", "lessons"] as const)
                    .filter((unit) => booked[unit])
                    .map((unit) => units(booked[unit], unit))
                    .join(" e ")}
                </p>
              )}
            </div>
            {staff && !staff.archived && !assigning && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setAssigning(true)}
              >
                <Plus className="size-4" />
                Assegna pacchetto
              </Button>
            )}
          </div>
          {wallet.credits.length ? (
            <ul className="space-y-3">
              {wallet.credits.toReversed().map((credit) => {
                const remaining = remainingCredit(wallet, credit);
                const total = creditTotal(credit);
                const open = credit.price - paidAmount(credit);
                return (
                  <li
                    key={credit.id}
                    className="space-y-3 rounded-2xl border bg-card p-4 text-sm sm:p-5"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
                      <div className="min-w-0">
                        <p className="font-medium">{credit.name}</p>
                        <p className="text-muted-foreground">
                          Acquistato il {date(credit.purchasedAt)}
                        </p>
                      </div>
                      <p
                        className={`tabular-nums ${open > 0 ? "font-medium text-[var(--workspace-accent)]" : "text-muted-foreground"}`}
                      >
                        {open > 0
                          ? `Da pagare ${euro(open)} di ${euro(credit.price)}`
                          : `Pagato · ${euro(credit.price)}`}
                      </p>
                    </div>
                    <div>
                      <p className="mb-1.5 flex items-baseline justify-between gap-3 tabular-nums">
                        <span className="text-base font-semibold">
                          {remaining > 0
                            ? `Restano ${units(remaining, credit.unit)}`
                            : "Finito"}
                        </span>
                        <span className="text-muted-foreground">
                          {units(total - remaining, credit.unit)} usate su{" "}
                          {units(total, credit.unit)}
                        </span>
                      </p>
                      <div
                        className="h-1.5 overflow-hidden rounded-full bg-muted"
                        aria-hidden
                      >
                        <div
                          className="h-full rounded-full bg-primary"
                          style={{
                            width: `${total ? Math.min(100, (remaining / total) * 100) : 0}%`,
                          }}
                        />
                      </div>
                    </div>
                    {Boolean(credit.adjustments?.length) && (
                      <ul
                        className="space-y-1 text-muted-foreground"
                        aria-label="Correzioni del pacchetto"
                      >
                        {credit.adjustments!.toReversed().map((a) => (
                          <li key={a.id}>
                            {a.amount > 0 ? "+" : "−"}
                            {units(Math.abs(a.amount), credit.unit)} ·{" "}
                            {a.reason} · {date(a.at)}
                          </li>
                        ))}
                      </ul>
                    )}
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                      {staff && !staff.archived ? (
                        <label className="flex items-center gap-2 text-muted-foreground">
                          {creditExpired(credit) ? (
                            <span className="font-medium text-destructive">
                              Scaduto il
                            </span>
                          ) : (
                            "Scade il"
                          )}
                          <span className="w-40">
                            <DatePicker
                              aria-label={`Scadenza di ${credit.name}`}
                              value={credit.expiresAt ?? ""}
                              disabled={pending}
                              onChange={(next) =>
                                next &&
                                next !== credit.expiresAt &&
                                void asyncSubmit(
                                  {
                                    action: "expiry",
                                    studentId: staff.studentId,
                                    creditId: credit.id,
                                    expiresAt: next,
                                  },
                                  () => {},
                                )
                              }
                            />
                          </span>
                        </label>
                      ) : (
                        credit.expiresAt && (
                          <p
                            className={
                              creditExpired(credit)
                                ? "font-medium text-destructive"
                                : "text-muted-foreground"
                            }
                          >
                            {creditExpired(credit) ? "Scaduto il" : "Scade il"}{" "}
                            {formatDate(credit.expiresAt)}
                          </p>
                        )
                      )}
                      {staff && !staff.archived && (
                        <CreditAdjuster
                          wallet={wallet}
                          credit={credit}
                          studentId={staff.studentId}
                          pending={pending}
                          submit={asyncSubmit}
                        />
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : (
            !assigning && (
              <p className="rounded-2xl border border-dashed px-4 py-6 text-center text-sm text-muted-foreground">
                Nessun pacchetto: le lezioni si pagano una per una.
              </p>
            )
          )}
          {staff && !staff.archived && assigning && (
            <form
              className="rounded-2xl border bg-card p-4 sm:p-5"
              onSubmit={addCredit}
            >
              <fieldset disabled={pending} className="space-y-3">
                <Field
                  label="Quale pacchetto"
                  hint="Copre le lezioni individuali; quelle di gruppo si pagano a parte."
                >
                  <select
                    className={control}
                    value={purchase}
                    onChange={(e) => setPurchase(e.target.value)}
                  >
                    <option value="">Seleziona il pacchetto</option>
                    <option value="milano">
                      Milano 1:1 · 10 ore + 1 in regalo · 750 €
                    </option>
                    <option value="package">Pacchetto personalizzato</option>
                  </select>
                </Field>
                {purchase && purchase !== "milano" && (
                  <>
                    <Field label="Nome">
                      <input
                        required
                        name="name"
                        maxLength={100}
                        className={control}
                      />
                    </Field>
                    <div className="grid gap-3 sm:grid-cols-3">
                      <Field label="Unità">
                        <select
                          className={control}
                          value={unit}
                          onChange={(e) =>
                            setUnit(
                              e.target.value === "minutes"
                                ? "minutes"
                                : "lessons",
                            )
                          }
                        >
                          <option value="minutes">Ore</option>
                          <option value="lessons">Lezioni</option>
                        </select>
                      </Field>
                      <Field
                        label={
                          unit === "minutes"
                            ? "Ore acquistate"
                            : "Lezioni acquistate"
                        }
                      >
                        <input
                          key={unit}
                          required
                          name="quantity"
                          type="number"
                          min={unit === "minutes" ? 0.25 : 1}
                          step={unit === "minutes" ? 0.25 : 1}
                          max={unit === "minutes" ? 1000 : 60000}
                          className={control}
                        />
                      </Field>
                      <Field label="Prezzo totale (€)">
                        <input
                          required
                          name="price"
                          type="number"
                          min="0"
                          max="100000"
                          step="0.01"
                          className={control}
                        />
                      </Field>
                    </div>
                  </>
                )}
                {purchase && (
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Field
                      label="Acquistato il"
                      hint="Per un pacchetto già in corso, la data in cui è stato comprato."
                    >
                      <DatePicker
                        required
                        value={purchasedOn}
                        max={todayRome()}
                        onChange={(next) => {
                          setPurchasedOn(next);
                          const suggested = next && defaultExpiry(next);
                          if (suggested)
                            setExpiry(
                              suggested < todayRome() ? todayRome() : suggested,
                            );
                        }}
                      />
                    </Field>
                    <Field
                      label={
                        purchase === "milano" || unit === "minutes"
                          ? "Ore già usate"
                          : "Lezioni già usate"
                      }
                      hint="Fatte prima di registrare il pacchetto nel CRM."
                    >
                      <input
                        name="usedBefore"
                        type="number"
                        min="0"
                        max="1000"
                        step={
                          purchase === "milano" || unit === "minutes" ? 0.25 : 1
                        }
                        defaultValue={0}
                        className={control}
                      />
                    </Field>
                  </div>
                )}
                {purchase && (
                  <label className="flex min-h-9 items-center gap-2 text-sm">
                    <input type="checkbox" name="paid" /> Già incassato per
                    intero, alla data di acquisto
                  </label>
                )}
                {purchase && (
                  <Field
                    label="Scade il"
                    hint="Di default un anno dall’acquisto: puoi cambiarla. Il pacchetto resta usabile, la data serve a ricordare la scadenza."
                  >
                    <DatePicker
                      required
                      value={expiry}
                      min={todayRome()}
                      onChange={setExpiry}
                    />
                  </Field>
                )}
                <div className="flex gap-2">
                  <Button type="submit" size="sm" disabled={!purchase}>
                    Assegna
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setAssigning(false);
                      setPurchase("");
                    }}
                  >
                    Annulla
                  </Button>
                </div>
              </fieldset>
            </form>
          )}
        </div>
      )}
      {show("lessons") && (
        <div className="space-y-3">
          <div className="flex min-h-9 flex-wrap items-center justify-between gap-3">
            <h2 className="text-base font-semibold">Lezioni svolte</h2>
            {staff && !staff.archived && (
              <AddLesson
                wallet={wallet}
                studentId={staff.studentId}
                pending={pending}
                submit={asyncSubmit}
              />
            )}
          </div>
          {wallet.lessons.length ? (
            <ul className="divide-y rounded-2xl border bg-card px-4 sm:px-5">
              {wallet.lessons
                .toSorted(
                  (a, b) => Date.parse(b.startsAt) - Date.parse(a.startsAt),
                )
                .map((lesson) => (
                  <li
                    key={lesson.id}
                    className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3 text-sm"
                  >
                    <div className="min-w-0 flex-1 basis-52">
                      <p className="font-medium">
                        {date(lesson.startsAt)} · {lessonVenues[lesson.venue]}
                      </p>
                      <p className="text-muted-foreground">
                        {isIndividualLesson(lesson)
                          ? "Individuale"
                          : `Di gruppo, ${lesson.participants} ${lesson.participants === 1 ? "presente" : "presenti"}`}{" "}
                        · {hours(lesson.minutes)}
                        {lesson.title === "Lezione individuale" ||
                        lesson.title === "Lezione di gruppo"
                          ? ""
                          : ` · ${lesson.title}`}
                      </p>
                    </div>
                    <LessonPaymentState lesson={lesson} />
                    {staff && !staff.archived && (
                      <LessonChargeEditor
                        wallet={wallet}
                        lesson={lesson}
                        studentId={staff.studentId}
                        pending={pending}
                        submit={asyncSubmit}
                      />
                    )}
                  </li>
                ))}
            </ul>
          ) : (
            <p className="rounded-2xl border border-dashed px-4 py-6 text-center text-sm text-muted-foreground">
              Nessuna lezione svolta.
            </p>
          )}
        </div>
      )}
      {show("payments") && staff && charges.length > 0 && (
        <form
          className="rounded-2xl border bg-card p-4 sm:p-5"
          onSubmit={(event) => {
            event.preventDefault();
            const form = event.currentTarget;
            const data = new FormData(form);
            const selected = charges.find(
              ({ item, category }) =>
                `${category}:${item.id}` === data.get("item"),
            );
            if (!selected) return;
            void asyncSubmit(
              {
                action: "payment",
                studentId: staff.studentId,
                category: selected.category,
                targetId: selected.item.id,
                amount: Math.round(Number(data.get("amount")) * 100),
              },
              () => form.reset(),
            );
          }}
        >
          <fieldset
            disabled={pending}
            className="flex flex-wrap items-end gap-3"
          >
            <legend className="mb-3 text-base font-semibold">
              Registra un pagamento
            </legend>
            <div className="min-w-44 flex-1">
              <Field label="Voce da saldare">
                <select name="item" required className={control}>
                  <option value="">Seleziona</option>
                  {charges.map(({ item, category, label }) => (
                    <option
                      key={`${category}:${item.id}`}
                      value={`${category}:${item.id}`}
                    >
                      {label} · residuo {euro(item.price - paidAmount(item))}
                    </option>
                  ))}
                </select>
              </Field>
            </div>
            <Field label="Importo (€)">
              <input
                name="amount"
                required
                type="number"
                min="0.01"
                max="100000"
                step="0.01"
                className={control}
              />
            </Field>
            <Button type="submit" size="sm">
              Registra pagamento
            </Button>
          </fieldset>
        </form>
      )}
    </section>
  );
}

/** How a lesson was paid, in plain words. */
function LessonPaymentState({
  lesson,
}: {
  lesson: LessonWallet["lessons"][number];
}) {
  const paid = paidAmount(lesson);
  const open = lesson.price - paid;
  const [text, tone] = lesson.creditId
    ? ["Dal pacchetto", "bg-muted text-foreground"]
    : open > 0
      ? [
          paid
            ? `Da pagare ${euro(open)} di ${euro(lesson.price)}`
            : `Da pagare ${euro(open)}`,
          "bg-amber-500/10 text-amber-900 dark:text-amber-200",
        ]
      : [
          lesson.price ? `Pagata ${euro(lesson.price)}` : "Gratuita",
          "bg-emerald-500/10 text-emerald-800 dark:text-emerald-300",
        ];
  return (
    <span
      className={`inline-flex rounded-full px-2.5 py-1 text-xs font-medium whitespace-nowrap tabular-nums ${tone}`}
    >
      {text}
    </span>
  );
}
