"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { DatePicker } from "@/components/ui/date-time-picker";
import { todayRome } from "./fitness-logic";
import { defaultExpiry, type WalletCommand } from "./lesson-wallet";
import { euro } from "./money";
import { packCredit, priceListOf } from "./price-list";
import { useCan, useCrm } from "./store";
import { Field, control } from "./ui";

const custom = "custom";

/** Assigns a pack of the price list, or one agreed with the student. */
export function AssignPack({
  studentId,
  pending,
  submit,
  close,
}: {
  studentId: string;
  pending: boolean;
  submit: (command: WalletCommand, onSuccess: () => void) => Promise<void>;
  close: () => void;
}) {
  const { packs } = priceListOf(useCrm());
  const canEditList = useCan()("settings");
  const [purchase, setPurchase] = useState("");
  const [expiry, setExpiry] = useState(() => defaultExpiry(new Date()));
  const [customUnit, setCustomUnit] = useState<"minutes" | "lessons">(
    "minutes",
  );
  const [purchasedOn, setPurchasedOn] = useState(todayRome);
  const listed = packs.find((p) => p.id === purchase);
  const unit = listed?.unit ?? customUnit;
  const assign = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const perUnit = unit === "minutes" ? 60 : 1;
    const credit = listed
      ? packCredit(listed)
      : {
          name: String(data.get("name")),
          kind: "package" as const,
          quantity: Math.round(Number(data.get("quantity")) * perUnit),
          unit,
          price: Math.round(Number(data.get("price")) * 100),
          individual: true,
        };
    void submit(
      {
        action: "credit",
        studentId,
        credit: {
          ...credit,
          expiresAt: expiry,
          purchasedOn,
          paid: data.get("paid") === "on",
          usedBefore: Math.round(Number(data.get("usedBefore") || 0) * perUnit),
        },
      },
      close,
    );
  };
  return (
    <form className="rounded-2xl border bg-card p-4 sm:p-5" onSubmit={assign}>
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
            {packs.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} · {euro(p.price)}
              </option>
            ))}
            <option value={custom}>Pacchetto personalizzato</option>
          </select>
        </Field>
        {canEditList && !purchase && (
          <p className="text-sm text-muted-foreground">
            I pacchetti in elenco si modificano in{" "}
            <Link
              href="/admin/listini"
              className="underline underline-offset-4 hover:text-foreground"
            >
              Listini
            </Link>
            .
          </p>
        )}
        {purchase === custom && (
          <>
            <Field label="Nome">
              <input required name="name" maxLength={100} className={control} />
            </Field>
            <div className="grid gap-3 sm:grid-cols-3">
              <Field label="Unità">
                <select
                  className={control}
                  value={unit}
                  onChange={(e) =>
                    setCustomUnit(
                      e.target.value === "minutes" ? "minutes" : "lessons",
                    )
                  }
                >
                  <option value="minutes">Ore</option>
                  <option value="lessons">Lezioni</option>
                </select>
              </Field>
              <Field
                label={
                  unit === "minutes" ? "Ore acquistate" : "Lezioni acquistate"
                }
              >
                <input
                  key={unit}
                  required
                  name="quantity"
                  type="number"
                  min={unit === "minutes" ? 0.25 : 1}
                  step={unit === "minutes" ? 0.25 : 1}
                  max={1000}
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
          <>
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
                  unit === "minutes" ? "Ore già usate" : "Lezioni già usate"
                }
                hint="Fatte prima di registrare il pacchetto nel CRM."
              >
                <input
                  key={unit}
                  name="usedBefore"
                  type="number"
                  min="0"
                  max="1000"
                  step={unit === "minutes" ? 0.25 : 1}
                  defaultValue={0}
                  className={control}
                />
              </Field>
            </div>
            <label className="flex min-h-9 items-center gap-2 text-sm">
              <input type="checkbox" name="paid" /> Già incassato per intero,
              alla data di acquisto
            </label>
            <Field
              label="Promemoria il"
              hint="Il pacchetto non scade: in questa data la Home te lo ricorda, se ci sono ancora ore."
            >
              <DatePicker
                required
                value={expiry}
                min={todayRome()}
                onChange={setExpiry}
              />
            </Field>
          </>
        )}
        <div className="flex gap-2">
          <Button type="submit" size="sm" disabled={!purchase}>
            Assegna
          </Button>
          <Button type="button" size="sm" variant="outline" onClick={close}>
            Annulla
          </Button>
        </div>
      </fieldset>
    </form>
  );
}
