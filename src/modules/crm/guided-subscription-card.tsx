"use client";

import Link from "next/link";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { formatDate } from "@/lib/format";
import {
  romeDay,
  subscriptionPhaseLabels,
  type StudentSubscription,
  type SubscriptionPhase,
} from "./guided-subscriptions";
import { euro } from "./money";
import { guidedLabel } from "./plan-cycles";
import { StatusPill, type PillTone } from "./status-pill";
import { openStripe } from "./subscribe-form";
import { FormError } from "./ui";

export const phaseTone: Record<SubscriptionPhase, PillTone> = {
  active: "green",
  ending: "sky",
  past_due: "amber",
  ended: "muted",
};
type Action = "manage" | "card" | "cancel" | "pay";

/** The student's subscription: where it stands and what they can do. */
export function GuidedSubscriptionCard({
  subscription: s,
  payments = false,
}: {
  subscription: StudentSubscription;
  /** With the list of what was paid. */
  payments?: boolean;
}) {
  const [pending, setPending] = useState<Action | null>(null),
    [error, setError] = useState("");
  const go = async (action: Action) => {
    setPending(action);
    setError("");
    try {
      await openStripe("/api/abbonamento/gestisci", { action });
    } catch (e) {
      setError((e as Error).message);
      setPending(null);
    }
  };
  const button = (
    action: Action,
    label: string,
    variant: "default" | "outline" = "outline",
  ) => (
    <Button
      variant={variant}
      disabled={pending !== null}
      onClick={() => void go(action)}
    >
      {pending === action ? "Apro Stripe…" : label}
    </Button>
  );
  const name = guidedLabel(s.category);
  const text = {
    active: `Si rinnova il ${formatDate(s.date)} per ${euro(s.price)} e apre il blocco successivo.`,
    ending: `Non pagherai altro. Puoi allenarti fino al ${formatDate(s.date)}.`,
    past_due: s.open
      ? "L’ultimo rinnovo non è riuscito. Paga ora per non perdere il programma."
      : "L’ultimo rinnovo non è riuscito e il programma è chiuso. Appena paghi si apre il blocco nuovo.",
    ended: s.open
      ? "L’abbonamento è terminato. Le settimane già pagate restano aperte."
      : "L’abbonamento è terminato. Se torni, riparti dal blocco successivo all’ultimo ricevuto.",
  }[s.phase];
  return (
    <section
      aria-labelledby="guided-subscription"
      className="mb-5 rounded-3xl border bg-card p-5 sm:p-7"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2
          id="guided-subscription"
          className="text-xl font-semibold tracking-tight"
        >
          Abbonamento {name}
        </h2>
        <StatusPill tone={phaseTone[s.phase]}>
          {subscriptionPhaseLabels[s.phase]}
        </StatusPill>
      </div>
      <p className="mt-2 text-sm leading-6 text-muted-foreground">{text}</p>
      <div className="mt-4 flex flex-wrap gap-2">
        {s.phase === "active" && (
          <>
            {button("card", "Cambia carta")}
            {button("cancel", "Disdici")}
          </>
        )}
        {s.phase === "ending" &&
          button("manage", "Riattiva l’abbonamento", "default")}
        {s.phase === "past_due" && (
          <>
            {button("pay", `Paga ${euro(s.price)}`, "default")}
            {button("cancel", "Disdici")}
          </>
        )}
        {s.phase === "ended" && (
          <Button asChild>
            <Link href={`/abbonamento/${s.category}`}>Abbonati di nuovo</Link>
          </Button>
        )}
      </div>
      <div className="mt-3 empty:hidden">
        <FormError message={error} />
      </div>
      {payments && s.payments.length > 0 && (
        <>
          <ul className="mt-5 divide-y border-t text-sm">
            {s.payments.map((p) => (
              <li key={p.id} className="flex justify-between gap-3 py-2.5">
                <span>
                  {p.amount < 0 ? "Rimborso" : "Pagamento"} del{" "}
                  {formatDate(romeDay(p.date))}
                </span>
                <span className="font-medium whitespace-nowrap tabular-nums">
                  {euro(p.amount)}
                </span>
              </li>
            ))}
          </ul>
          <Button
            variant="outline"
            className="mt-2"
            disabled={pending !== null}
            onClick={() => void go("manage")}
          >
            {pending === "manage" ? "Apro Stripe…" : "Scarica le ricevute"}
          </Button>
        </>
      )}
    </section>
  );
}
