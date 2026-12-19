"use client";

import { formatDate } from "@/lib/format";
import {
  isLive,
  romeDay,
  subscriptionPhase,
  subscriptionPhaseLabels,
  type GuidedSubscription,
} from "./guided-subscriptions";
import { phaseTone } from "./guided-subscription-card";
import { euro } from "./money";
import { cycleDays, shiftDay } from "./plan-cycles";
import { StatusPill } from "./status-pill";
import { useCan } from "./store";

/** The Stripe subscription of a student, as the team sees it. */
export function GuidedBilling({
  subscription: s,
}: {
  subscription: GuidedSubscription;
}) {
  const can = useCan();
  const money = can("coaching") || can("accounting.online");
  const phase = subscriptionPhase(s);
  const payments = s.payments.toReversed();
  return (
    <section className="rounded-2xl border bg-card p-4">
      <h2 className="text-sm font-semibold">Abbonamento</h2>
      <dl className="mt-3 grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-4 gap-y-2 text-sm">
        <dt className="text-muted-foreground">Stato</dt>
        <dd>
          <StatusPill tone={phaseTone[phase]}>
            {subscriptionPhaseLabels[phase]}
          </StatusPill>
        </dd>
        <dt className="text-muted-foreground">
          {
            {
              active: "Rinnovo",
              ending: "Fino al",
              past_due: "Da pagare dal",
              ended: "Finito il",
            }[phase]
          }
        </dt>
        <dd className="tabular-nums">
          {formatDate(
            phase === "past_due"
              ? // Stripe already counts the weeks that were not paid.
                shiftDay(romeDay(s.periodEnd), -cycleDays)
              : romeDay(s.endedAt ?? s.endsAt ?? s.periodEnd),
          )}
        </dd>
        {money && (
          <>
            <dt className="text-muted-foreground">Importo</dt>
            <dd className="tabular-nums">{euro(s.price)} ogni 4 settimane</dd>
          </>
        )}
      </dl>
      {money && payments.length > 0 && (
        <>
          <h3 className="mt-4 text-xs font-medium text-muted-foreground">
            Pagamenti
          </h3>
          <ul className="mt-2 space-y-1.5 text-sm">
            {payments.map((p) => (
              <li key={p.id}>
                <span className="flex justify-between gap-3 tabular-nums">
                  <span>{formatDate(romeDay(p.date))}</span>
                  <span>{euro(p.amount)}</span>
                </span>
                {p.refunds?.map((r) => (
                  <span
                    key={r.id}
                    className="flex justify-between gap-3 text-muted-foreground tabular-nums"
                  >
                    <span>Rimborso del {formatDate(romeDay(r.date))}</span>
                    <span>{euro(-r.amount)}</span>
                  </span>
                ))}
              </li>
            ))}
          </ul>
        </>
      )}
      <p className="mt-3 text-xs text-muted-foreground">
        {isLive(s)
          ? "I blocchi si aprono da soli a ogni pagamento. Disdette e rimborsi si fanno su Stripe. "
          : "I rimborsi si fanno su Stripe. "}
        <a
          href={`https://dashboard.stripe.com/subscriptions/${encodeURIComponent(s.id)}`}
          target="_blank"
          rel="noreferrer"
          className="text-foreground underline underline-offset-4"
        >
          Apri su Stripe
        </a>
      </p>
    </section>
  );
}
