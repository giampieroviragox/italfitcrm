"use client";
import { SelectControl } from "@/components/ui/select-control";
import type { CrmStudent } from "./model";
import {
  remainingCredit,
  usableCredits,
  venueOfLocation,
  type LessonBilling,
  type LessonWallet,
} from "./lesson-wallet";
import {
  bookedCharges,
  bookedFromPacks,
  type ExpectedCharge,
} from "./lesson-accrual";
import { lessonPrice, priceListOf } from "./price-list";
import { useCrm } from "./store";
import { units } from "./lesson-wallet-view";
import { euro } from "./money";
import { Field, control } from "./ui";

/**
 * «Restano 6 h · 2 h già prenotate»: what is left in a student's packs and how
 * much of it is taken by lessons still to be counted.
 */
export function PackBalance({
  wallet,
  booked,
}: {
  wallet?: LessonWallet;
  booked?: { minutes: number; lessons: number };
}) {
  const open = (wallet?.credits ?? []).flatMap((credit) => {
    const left = remainingCredit(wallet!, credit);
    return left > 0 ? [{ credit, left }] : [];
  });
  if (!open.length)
    return wallet?.credits.length ? "Pacchetto finito" : "Nessun pacchetto";
  const total = (unit: "minutes" | "lessons") =>
    open
      .filter((o) => o.credit.unit === unit)
      .reduce((sum, o) => sum + o.left, 0);
  const parts = (["minutes", "lessons"] as const).flatMap((unit) =>
    total(unit) ? [units(total(unit), unit)] : [],
  );
  const taken = (["minutes", "lessons"] as const).flatMap((unit) =>
    booked?.[unit] ? [units(booked[unit], unit)] : [],
  );
  return `Pacchetto: restano ${parts.join(" e ")}${
    taken.length ? ` · ${taken.join(" e ")} già prenotate` : ""
  }`;
}

/** The pack balance of a student, with the bookings read from the CRM. */
export function StudentPackBalance({ student }: { student: CrmStudent }) {
  const { charges } = bookedCharges(useCrm(), student);
  return (
    <PackBalance
      wallet={student.lessonWallet}
      booked={bookedFromPacks(charges.values())}
    />
  );
}

/** What a booked lesson will do to the student's account, for the team. */
export function ChargeLabel({ charge }: { charge: ExpectedCharge }) {
  if (charge.from === "pack")
    return `Scala ${units(charge.quantity, charge.unit)} dal pacchetto`;
  return `${charge.price === undefined ? "Da pagare: prezzo da inserire" : `Da pagare ${euro(charge.price)}`}${charge.group ? " · lezione di gruppo" : ""}`;
}

/** The same, for the student who books: what it costs and why. */
export function StudentChargeNote({
  charge,
  people,
  hasPack,
}: {
  charge: ExpectedCharge;
  people: number;
  hasPack: boolean;
}) {
  if (charge.from === "pack")
    return `Scala ${units(charge.quantity, charge.unit)} dal tuo pacchetto.`;
  if (charge.price === undefined)
    return "Da pagare a parte: il prezzo lo conferma il team.";
  if (!charge.group) return `Da pagare: ${euro(charge.price)}.`;
  return `Da pagare a parte: ${euro(charge.price)} a persona con ${people} ${people === 1 ? "iscritto" : "iscritti"}; il prezzo finale dipende da quanti partecipano.${hasPack ? " Il pacchetto vale solo per le lezioni individuali." : ""}`;
}

export const billingLabel = (billing: LessonBilling) =>
  billing.from === "pack"
    ? "Da scalare dal pacchetto."
    : billing.price !== undefined
      ? `Da pagare a parte: ${euro(billing.price)} a persona.`
      : "Da pagare a parte, a listino.";

/** "45" or "45,50" in cents; undefined when empty, null when not valid. */
export function priceInCents(text: string) {
  if (!text.trim()) return undefined;
  const value = Math.round(Number(text.replace(",", ".")) * 100);
  return Number.isFinite(value) && value >= 0 && value <= 10_000_000
    ? value
    : null;
}

/** Price per person of a lesson paid on its own; empty means the list price. */
export function LessonPriceField({
  listPrice,
  value,
  onChange,
  required,
}: {
  listPrice?: number;
  value: number | undefined;
  onChange: (price: number | undefined) => void;
  required?: boolean;
}) {
  return (
    <Field
      label="Prezzo a persona (€)"
      hint={
        listPrice !== undefined
          ? `A listino ${euro(listPrice)}. Scrivi un importo solo se diverso.`
          : "Il listino non copre questa durata o questo numero di persone."
      }
    >
      <input
        className={control}
        type="number"
        min="0"
        max="100000"
        step="0.01"
        required={required && listPrice === undefined}
        placeholder={listPrice !== undefined ? String(listPrice / 100) : ""}
        defaultValue={value === undefined ? "" : value / 100}
        onChange={(e) => onChange(priceInCents(e.target.value) ?? undefined)}
      />
    </Field>
  );
}

/**
 * How a lesson added by the team will be paid. With one student it can use
 * their pack; with more people it is always paid on its own.
 */
export function LessonBillingFields({
  students,
  location,
  startsAt,
  minutes,
  value,
  onChange,
}: {
  students: CrmStudent[];
  location: string;
  startsAt: string;
  minutes: number;
  value: LessonBilling | undefined;
  onChange: (billing: LessonBilling | undefined) => void;
}) {
  const list = priceListOf(useCrm(), startsAt || undefined);
  const venue = venueOfLocation(location);
  const only = students.length === 1 ? students[0] : undefined;
  const covered = Boolean(
    only && venue && usableCredits(only.lessonWallet, venue, minutes).length,
  );
  const several = students.length > 1;
  const from = several ? "price" : (value?.from ?? "");
  return (
    <fieldset className="min-w-0 space-y-4">
      <legend className="sr-only">Pagamento della lezione</legend>
      {students.length > 0 && (
        <ul className="space-y-1 text-sm">
          {students.map((s) => (
            <li key={s.id} className="flex flex-wrap justify-between gap-x-3">
              <span>
                {s.firstName} {s.lastName}
              </span>
              <span className="text-muted-foreground">
                <StudentPackBalance student={s} />
              </span>
            </li>
          ))}
        </ul>
      )}
      <Field
        label="Come si paga"
        hint={
          several
            ? "Con più studenti la lezione si paga a parte e non scala dal pacchetto."
            : from === "pack" && only && !covered
              ? "Nessun pacchetto con ore residue copre questa lezione."
              : "Puoi cambiarlo quando registri le presenze."
        }
      >
        <SelectControl
          className={control}
          value={from}
          disabled={several}
          onChange={(e) =>
            onChange(
              e.target.value === "pack"
                ? { from: "pack" }
                : e.target.value === "price"
                  ? { from: "price" }
                  : undefined,
            )
          }
        >
          <option value="">
            Automatico: dal pacchetto se c’è, altrimenti a listino
          </option>
          <option value="pack">Dal pacchetto dello studente</option>
          <option value="price">A parte, con un prezzo</option>
        </SelectControl>
      </Field>
      {from === "price" && (
        <LessonPriceField
          listPrice={
            venue &&
            lessonPrice(list, venue, Math.max(1, students.length), minutes)
          }
          value={value?.from === "price" ? value.price : undefined}
          onChange={(price) =>
            onChange({
              from: "price",
              ...(price === undefined ? {} : { price }),
            })
          }
        />
      )}
    </fieldset>
  );
}
