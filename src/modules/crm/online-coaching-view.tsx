"use client";

import { useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { DatePicker } from "@/components/ui/date-time-picker";
import { SelectControl } from "@/components/ui/select-control";
import { formatDate } from "@/lib/format";
import { byStart, periodLabel } from "./plan-cycles";
import { cn } from "@/lib/utils";
import { ConfirmDialog } from "./confirm-dialog";
import { romeLocal, todayRome } from "./fitness-logic";
import { euro } from "./lesson-wallet-view";
import { normalize, type CrmState, type CrmStudent } from "./model";
import {
  assignmentCoachId,
  assignmentsInPeriod,
  coachingOutstanding,
  coachingDurations,
  coachingPrices,
  defaultEndDate,
  defaultPaymentDay,
  includedPlans,
  plansDelivered,
  programCoachId,
  nextDay,
  subscriptionOpen,
  subscriptionPaid,
  subscriptionStatus,
  subscriptionStatusLabels,
  type CoachingDuration,
  type OnlineSubscription,
  type PackageSlot,
  type SubscriptionStatus,
} from "./online-coaching";
import { updateCrm, updateOnlineCoaching, useCan, useCrm } from "./store";
import { ArchivedRecords } from "./archived-records-view";
import { ReceiptList } from "./receipts-view";
import { BillingLines } from "./billing-details-view";
import type { PlanAssignment } from "./fitness-model";
import { StatusPill, type PillTone } from "./status-pill";
import { coachName } from "./student-coach";
import { Field, FormError, control } from "./ui";

const statusTone: Record<SubscriptionStatus, PillTone> = {
  upcoming: "sky",
  active: "green",
  expiring: "amber",
  expired: "muted",
};
export function SubscriptionStatusBadge({
  status,
}: {
  status: SubscriptionStatus;
}) {
  return (
    <StatusPill tone={statusTone[status]}>
      {subscriptionStatusLabels[status]}
    </StatusPill>
  );
}

export const durationLabel = (months: number) => `${months} mesi`;
export const coachLabel = (state: CrmState, coachId: string) =>
  state.admins.find((a) => a.id === coachId)?.name ?? "Coach non disponibile";

/** The admin matching the student's reference coach, else the owner. */
function defaultCoachId(state: CrmState, student: CrmStudent) {
  const name = normalize(coachName(student.coach));
  return (
    state.admins.find((a) => normalize(coachName(a.name)) === name)?.id ??
    state.admins.find((a) => a.role === "owner")?.id ??
    ""
  );
}

function SubscriptionForm({
  student,
  editing,
  close,
}: {
  student: CrmStudent;
  editing?: OnlineSubscription;
  close: () => void;
}) {
  const state = useCrm();
  const today = todayRome();
  const latest = (student.onlineSubscriptions ?? [])
    .filter((s) => s.id !== editing?.id)
    .toSorted((a, b) => b.endsOn.localeCompare(a.endsOn))[0];
  const initialStart =
    editing?.startsOn ??
    (latest && latest.endsOn >= today ? nextDay(latest.endsOn) : today);
  const initialDuration = editing?.durationMonths ?? 3;
  const [duration, setDuration] = useState<CoachingDuration>(initialDuration);
  const [startsOn, setStartsOn] = useState(initialStart);
  const [endsOn, setEndsOn] = useState(
    editing?.endsOn ?? defaultEndDate(initialStart, initialDuration),
  );
  const [endCustom, setEndCustom] = useState(
    editing
      ? editing.endsOn !==
          defaultEndDate(editing.startsOn, editing.durationMonths)
      : false,
  );
  const [price, setPrice] = useState(
    String((editing?.price ?? coachingPrices[initialDuration]) / 100),
  );
  const [priceCustom, setPriceCustom] = useState(
    editing ? editing.price !== coachingPrices[editing.durationMonths] : false,
  );
  const [coachId, setCoachId] = useState(
    editing?.coachId ?? defaultCoachId(state, student),
  );
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const lock = useRef(false);
  const computedEnd = defaultEndDate(startsOn, duration);

  const changeDuration = (value: CoachingDuration) => {
    setDuration(value);
    if (!endCustom) setEndsOn(defaultEndDate(startsOn, value));
    if (!priceCustom) setPrice(String(coachingPrices[value] / 100));
  };
  const changeStart = (value: string) => {
    setStartsOn(value);
    if (!endCustom && value) setEndsOn(defaultEndDate(value, duration));
  };
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (lock.current) return;
    lock.current = true;
    setPending(true);
    setError("");
    try {
      const subscription = {
        durationMonths: duration,
        startsOn,
        endsOn,
        coachId,
        price: Math.round(Number(price) * 100),
      };
      await updateOnlineCoaching(
        editing
          ? {
              action: "update",
              studentId: student.id,
              subscriptionId: editing.id,
              subscription,
            }
          : { action: "create", studentId: student.id, subscription },
      );
      close();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      lock.current = false;
      setPending(false);
    }
  };
  return (
    <form
      onSubmit={submit}
      className="space-y-4 rounded-xl border bg-card p-4"
      aria-busy={pending}
    >
      <h3 className="text-sm font-semibold">
        {editing ? "Modifica abbonamento" : "Nuovo abbonamento"}
      </h3>
      <FormError message={error} />
      <fieldset disabled={pending} className="space-y-4">
        <div role="radiogroup" aria-label="Durata" className="space-y-1.5">
          <span className="block text-sm font-medium">Durata</span>
          <div className="grid grid-cols-3 gap-2">
            {coachingDurations.map((months) => (
              <button
                key={months}
                type="button"
                role="radio"
                aria-checked={duration === months}
                onClick={() => changeDuration(months)}
                className={cn(
                  "min-h-14 rounded-xl border px-3 py-2 text-left text-sm transition-colors focus-visible:outline-2 focus-visible:outline-primary",
                  duration === months
                    ? "border-foreground bg-muted"
                    : "hover:bg-subtle",
                )}
              >
                <span className="block font-semibold">
                  {durationLabel(months)}
                </span>
                <span className="block text-xs text-muted-foreground tabular-nums">
                  {months} piani · {euro(coachingPrices[months])}
                </span>
              </button>
            ))}
          </div>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Valido dal">
            <DatePicker required value={startsOn} onChange={changeStart} />
          </Field>
          <Field
            label="Valido fino al"
            hint={
              endCustom
                ? `Data personalizzata. Con ${durationLabel(duration)}: ${formatDate(computedEnd)}.`
                : `Calcolata su ${durationLabel(duration)}. Puoi modificarla.`
            }
          >
            <DatePicker
              required
              min={startsOn}
              value={endsOn}
              onChange={(value) => {
                setEndsOn(value);
                setEndCustom(value !== computedEnd);
              }}
            />
          </Field>
        </div>
        {endCustom && (
          <button
            type="button"
            className="text-xs text-muted-foreground underline underline-offset-4 hover:text-foreground"
            onClick={() => {
              setEndsOn(computedEnd);
              setEndCustom(false);
            }}
          >
            Ripristina la scadenza calcolata
          </button>
        )}
        <div className="grid gap-3 sm:grid-cols-2">
          <Field
            label="Coach predefinito"
            hint="Per i programmi senza un coach scelto."
          >
            <SelectControl
              required
              className={control}
              value={coachId}
              onChange={(e) => setCoachId(e.target.value)}
            >
              {!coachId && <option value="">Seleziona il coach</option>}
              {state.admins.map((admin) => (
                <option key={admin.id} value={admin.id}>
                  {admin.name}
                </option>
              ))}
            </SelectControl>
          </Field>
          <Field
            label="Prezzo totale (€)"
            hint={
              priceCustom
                ? `Listino: ${euro(coachingPrices[duration])}.`
                : "Da listino. Puoi modificarlo."
            }
          >
            <input
              required
              type="number"
              min="0"
              max="100000"
              step="0.01"
              inputMode="decimal"
              className={control}
              value={price}
              onChange={(e) => {
                setPrice(e.target.value);
                setPriceCustom(
                  Math.round(Number(e.target.value) * 100) !==
                    coachingPrices[duration],
                );
              }}
            />
          </Field>
        </div>
        <p className="text-sm text-muted-foreground">
          Include {duration} piani da quattro settimane.
        </p>
        <div className="flex flex-wrap gap-2">
          <Button type="submit" size="sm">
            {pending
              ? "Salvataggio…"
              : editing
                ? "Salva modifiche"
                : "Crea abbonamento"}
          </Button>
          <Button type="button" variant="outline" size="sm" onClick={close}>
            Annulla
          </Button>
        </div>
      </fieldset>
    </form>
  );
}

export function OnlineCoachingPanel({ student }: { student: CrmStudent }) {
  const state = useCrm();
  const can = useCan();
  const manage = can("coaching");
  const money = manage || can("accounting.online");
  const today = todayRome();
  const [form, setForm] = useState<
    | { mode: "create" }
    | { mode: "edit"; subscription: OnlineSubscription }
    | null
  >(null);
  const [archiving, setArchiving] = useState<OnlineSubscription | null>(null);
  const [archiveError, setArchiveError] = useState("");
  const [archivePending, setArchivePending] = useState(false);
  const subscriptions = (student.onlineSubscriptions ?? []).toSorted((a, b) =>
    b.startsOn.localeCompare(a.startsOn),
  );
  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">Coaching online</h2>
          <p className="text-sm text-muted-foreground">
            Abbonamenti da 3, 6 o 12 mesi: un piano da quattro settimane per
            ogni mese.
          </p>
        </div>
        {!form && !student.archived && manage && (
          <Button size="sm" onClick={() => setForm({ mode: "create" })}>
            Nuovo abbonamento
          </Button>
        )}
      </div>
      {form && (
        <SubscriptionForm
          key={form.mode === "edit" ? form.subscription.id : "new"}
          student={student}
          editing={form.mode === "edit" ? form.subscription : undefined}
          close={() => setForm(null)}
        />
      )}
      {subscriptions.length ? (
        <ul className="divide-y rounded-2xl border bg-card">
          {subscriptions.map((s) => {
            const status = subscriptionStatus(s, today);
            const assigned = assignmentsInPeriod(
              state.assignments ?? [],
              student.id,
              s,
            );
            const sorted = byStart(assigned);
            return (
              <li
                key={s.id}
                className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2 px-4 py-3.5 text-sm"
              >
                <div className="min-w-0 space-y-1">
                  <p className="flex flex-wrap items-center gap-2 font-medium">
                    Coaching online · {durationLabel(s.durationMonths)}
                    <SubscriptionStatusBadge status={status} />
                  </p>
                  <p className="text-muted-foreground">
                    {formatDate(s.startsOn)} → {formatDate(s.endsOn)} · Coach
                    predefinito {coachLabel(state, s.coachId)}
                  </p>
                  <p className="text-muted-foreground tabular-nums">
                    Piani inclusi {includedPlans(s)} · assegnati nel periodo{" "}
                    {plansDelivered(assigned, s)}
                    {s.plansBefore ? ` (${s.plansBefore} prima del CRM)` : ""}
                    {money &&
                      ` · ${euro(s.price)} · incassato ${euro(subscriptionPaid(s))}`}
                  </p>
                  {money && s.payments?.length ? (
                    <SubscriptionPayments
                      studentId={student.id}
                      subscription={s}
                      editable={!student.archived}
                    />
                  ) : null}
                  {money && subscriptionOpen(s) > 0 && !student.archived && (
                    <SubscriptionPaymentForm
                      studentId={student.id}
                      subscription={s}
                    />
                  )}
                  {assigned.length > 0 && (
                    <ul className="flex flex-wrap gap-1.5 pt-1">
                      {sorted.map((a) => {
                        const coachId = assignmentCoachId(state, a);
                        return (
                          <li
                            key={a.id}
                            className={cn(
                              "rounded-full border px-2 py-0.5 text-xs",
                              coachId !== s.coachId &&
                                "border-foreground/40 font-medium",
                            )}
                          >
                            {periodLabel(a)} ·{" "}
                            {coachId ? coachLabel(state, coachId) : "—"}
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>
                {!student.archived && manage && (
                  <div className="flex gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setForm({ mode: "edit", subscription: s })}
                    >
                      Modifica
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setArchiveError("");
                        setArchiving(s);
                      }}
                    >
                      Archivia
                    </Button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      ) : (
        !form && (
          <p className="rounded-xl border border-dashed px-4 py-6 text-center text-sm text-muted-foreground">
            Nessun abbonamento Coaching online.
          </p>
        )
      )}
      {can("accounting.online") && (
        <div className="space-y-2">
          <h3 className="text-sm font-semibold">Dati di fatturazione</h3>
          <div className="rounded-xl border px-4 py-3 text-sm">
            <BillingLines billing={student.billingDetails} showName />
          </div>
        </div>
      )}
      {money && (student.shopPurchases?.length ?? 0) > 0 && (
        <div className="space-y-2">
          <h3 className="text-sm font-semibold">Acquisti dal sito</h3>
          <ul className="divide-y rounded-xl border text-sm">
            {student.shopPurchases!.toReversed().map((p) => (
              <li
                key={p.orderId}
                className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1 px-4 py-3"
              >
                <div>
                  <p className="font-medium">
                    {p.items.map((i) => i.name).join(", ")}
                  </p>
                  <p className="text-muted-foreground">
                    Ordine n. {p.orderId} · pagato il {formatDate(p.paidOn)}
                  </p>
                </div>
                <p className="font-medium tabular-nums">
                  {euro(p.items.reduce((sum, i) => sum + i.amount, 0))}
                </p>
              </li>
            ))}
          </ul>
        </div>
      )}
      {money && (student.onlineReceipts?.length ?? 0) > 0 && (
        <div className="space-y-2">
          <h3 className="text-sm font-semibold">
            Pagamenti dichiarati dallo studente
          </h3>
          <ReceiptList
            receipts={student.onlineReceipts ?? []}
            staff={{
              studentId: student.id,
              outstanding: coachingOutstanding(student),
              kind: "coaching",
            }}
          />
        </div>
      )}
      <ArchivedRecords
        student={student}
        kinds={["subscription"]}
        editable={manage && !student.archived}
      />
      <ConfirmDialog
        open={archiving !== null}
        title="Archiviare l’abbonamento?"
        description={
          archiving
            ? `L’abbonamento ${durationLabel(archiving.durationMonths)} dal ${formatDate(archiving.startsOn)} al ${formatDate(archiving.endsOn)} non sarà più attivo e non conterà più tra i pacchetti.${archiving.payments?.length ? " Gli incassi già ricevuti restano in contabilità." : ""} I piani già assegnati non cambiano. Lo trovi in «Archiviati» e puoi ripristinarlo quando vuoi.`
            : ""
        }
        confirmLabel="Archivia"
        busy={archivePending}
        error={archiveError}
        onCancel={() => setArchiving(null)}
        onConfirm={async () => {
          if (!archiving || archivePending) return;
          setArchivePending(true);
          try {
            await updateOnlineCoaching({
              action: "archive",
              studentId: student.id,
              subscriptionId: archiving.id,
            });
            setArchiving(null);
          } catch (e) {
            setArchiveError((e as Error).message);
          } finally {
            setArchivePending(false);
          }
        }}
      />
    </section>
  );
}

/** Coach of one program of a package, also before it is prepared. */
export function ProgramCoachSelect({
  studentId,
  subscription,
  slot,
}: {
  studentId: string;
  subscription: OnlineSubscription;
  slot: PackageSlot;
}) {
  const state = useCrm();
  const can = useCan();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const coachId =
    (slot.assignment && assignmentCoachId(state, slot.assignment)) ??
    programCoachId(subscription, slot.number);
  if (!can("coaching"))
    return (
      <p className="text-xs text-muted-foreground">
        {coachLabel(state, coachId)}
      </p>
    );
  return (
    <div className="mt-1">
      <SelectControl
        aria-label={`Coach del programma ${slot.number}`}
        className={control}
        value={coachId}
        disabled={pending}
        onChange={async (e) => {
          setPending(true);
          setError("");
          try {
            await updateOnlineCoaching({
              action: "programCoach",
              studentId,
              subscriptionId: subscription.id,
              number: slot.number,
              coachId: e.target.value,
            });
          } catch (err) {
            setError((err as Error).message);
          } finally {
            setPending(false);
          }
        }}
      >
        {state.admins.map((admin) => (
          <option key={admin.id} value={admin.id}>
            {admin.name}
          </option>
        ))}
      </SelectControl>
      {error && (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}

/** Reassigns the coach of one plan; the coach is credited in the month the cycle starts. */
export function PlanCoachSelect({
  assignment,
}: {
  assignment: PlanAssignment;
}) {
  const state = useCrm();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const can = useCan();
  const effective = assignmentCoachId(state, assignment) ?? "";
  if (!can("coaching"))
    return (
      <p className="text-sm text-muted-foreground">
        {effective ? coachLabel(state, effective) : "—"}
      </p>
    );
  return (
    <div className="min-w-48 space-y-1">
      <SelectControl
        aria-label={`Coach del piano ${periodLabel(assignment)}`}
        className={control}
        value={effective}
        disabled={pending}
        onChange={async (e) => {
          const coachId = e.target.value;
          if (!coachId || coachId === assignment.coachId) return;
          setPending(true);
          setError("");
          try {
            await updateCrm((s) => ({
              ...s,
              assignments: (s.assignments ?? []).map((a) =>
                a.id === assignment.id ? { ...a, coachId } : a,
              ),
            }));
          } catch (err) {
            setError((err as Error).message);
          } finally {
            setPending(false);
          }
        }}
      >
        {!effective && <option value="">Seleziona il coach</option>}
        {state.admins.map((admin) => (
          <option key={admin.id} value={admin.id}>
            {admin.name}
          </option>
        ))}
      </SelectControl>
      {!assignment.coachId && effective && (
        <p className="text-xs text-muted-foreground">
          Predefinito dall’abbonamento
        </p>
      )}
      {error && (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}

const paymentDayOf = (iso: string) => romeLocal(iso).slice(0, 10);

/** Payments of a subscription, each with the day it arrived and a way to correct it. */
function SubscriptionPayments({
  studentId,
  subscription,
  editable,
}: {
  studentId: string;
  subscription: OnlineSubscription;
  editable: boolean;
}) {
  const payments = (subscription.payments ?? []).toSorted((a, b) =>
    a.date.localeCompare(b.date),
  );
  return (
    <div className="space-y-1 text-xs text-muted-foreground">
      <p>Incassi</p>
      <ul className="space-y-1">
        {payments.map((p) => (
          <PaymentRow
            key={`${p.date}-${p.amount}`}
            studentId={studentId}
            subscriptionId={subscription.id}
            payment={p}
            editable={editable}
          />
        ))}
      </ul>
    </div>
  );
}

function PaymentRow({
  studentId,
  subscriptionId,
  payment,
  editable,
}: {
  studentId: string;
  subscriptionId: string;
  payment: NonNullable<OnlineSubscription["payments"]>[number];
  editable: boolean;
}) {
  const current = paymentDayOf(payment.date);
  const [editing, setEditing] = useState(false);
  const [paidOn, setPaidOn] = useState(current);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const today = todayRome();
  const label = `${formatDate(current)} · ${euro(payment.amount)}`;
  if (!editing)
    return (
      <li className="flex flex-wrap items-center gap-x-2 tabular-nums">
        <span>{label}</span>
        {editable && (
          <button
            type="button"
            aria-label={`Correggi la data dell’incasso del ${formatDate(current)} di ${euro(payment.amount)}`}
            className="font-semibold underline underline-offset-4 hover:text-foreground"
            onClick={() => {
              setPaidOn(current);
              setError("");
              setEditing(true);
            }}
          >
            Correggi data
          </button>
        )}
      </li>
    );
  return (
    <li>
      <form
        className="flex flex-wrap items-end gap-2 rounded-xl bg-muted p-3"
        onSubmit={async (event) => {
          event.preventDefault();
          if (!paidOn) return setError("Scegli la data dell’incasso.");
          if (paidOn > today)
            return setError("La data dell’incasso non può essere nel futuro.");
          if (paidOn === current) return setEditing(false);
          setPending(true);
          setError("");
          try {
            await updateOnlineCoaching({
              action: "paymentDate",
              studentId,
              subscriptionId,
              at: payment.date,
              amount: payment.amount,
              paidOn,
            });
            setEditing(false);
          } catch (e) {
            setError((e as Error).message);
          } finally {
            setPending(false);
          }
        }}
      >
        <Field label={`Data dell’incasso di ${euro(payment.amount)}`}>
          <DatePicker
            required
            max={today}
            value={paidOn}
            onChange={setPaidOn}
          />
        </Field>
        <Button type="submit" size="sm" disabled={pending}>
          {pending ? "Salvataggio…" : "Salva data"}
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={() => setEditing(false)}
        >
          Annulla
        </Button>
        <div className="basis-full">
          <FormError message={error} />
        </div>
      </form>
    </li>
  );
}

/** Registers money received for an online coaching subscription. */
function SubscriptionPaymentForm({
  studentId,
  subscription,
}: {
  studentId: string;
  subscription: OnlineSubscription;
}) {
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState("");
  const [paidOn, setPaidOn] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const left = subscriptionOpen(subscription);
  const today = todayRome();
  if (!open)
    return (
      <button
        type="button"
        className="text-xs font-semibold text-muted-foreground underline underline-offset-4 hover:text-foreground"
        onClick={() => {
          setAmount(String(left / 100).replace(".", ","));
          setPaidOn(defaultPaymentDay(subscription, today));
          setError("");
          setOpen(true);
        }}
      >
        Registra incasso · da incassare {euro(left)}
      </button>
    );
  return (
    <form
      className="mt-2 flex flex-wrap items-end gap-2 rounded-xl bg-muted p-3"
      onSubmit={async (event) => {
        event.preventDefault();
        const cents = Math.round(Number(amount.replace(",", ".")) * 100);
        if (!Number.isInteger(cents) || cents <= 0)
          return setError("Inserisci l’importo incassato.");
        if (!paidOn) return setError("Scegli la data dell’incasso.");
        if (paidOn > today)
          return setError("La data dell’incasso non può essere nel futuro.");
        setPending(true);
        setError("");
        try {
          await updateOnlineCoaching({
            action: "payment",
            studentId,
            subscriptionId: subscription.id,
            amount: cents,
            paidOn,
          });
          setOpen(false);
        } catch (e) {
          setError((e as Error).message);
        } finally {
          setPending(false);
        }
      }}
    >
      <Field label="Importo incassato (€)">
        <input
          inputMode="decimal"
          className={`${control} w-36 tabular-nums`}
          value={amount}
          onChange={(e) => setAmount(e.target.value.replace(/[^\d.,]/g, ""))}
        />
      </Field>
      <Field label="Data dell’incasso">
        <DatePicker required max={today} value={paidOn} onChange={setPaidOn} />
      </Field>
      <Button type="submit" size="sm" disabled={pending}>
        {pending ? "Salvataggio…" : "Registra"}
      </Button>
      <Button
        type="button"
        size="sm"
        variant="outline"
        onClick={() => setOpen(false)}
      >
        Annulla
      </Button>
      <div className="basis-full">
        <FormError message={error} />
      </div>
    </form>
  );
}
