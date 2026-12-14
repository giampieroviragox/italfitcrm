import Link from "next/link";
import {
  CalendarDays,
  Dumbbell,
  Layers,
  Lock,
  MoveUpRight,
} from "lucide-react";
import { formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { TierAccess } from "./model";
import {
  daysBetween,
  subscriptionStatus,
  subscriptionStatusLabels,
} from "./online-coaching";
import type { StudentCoaching } from "./student-portal-model";
import type { Receipt } from "./lesson-wallet";
import { euro } from "./money";
import { ReceiptForm, ReceiptList } from "./receipts-view";

export type StudentView =
  | "home"
  | "piano"
  | "programma"
  | "progressi"
  | "prenotazioni"
  | "profilo"
  | "chat"
  | "questionario";

export function StudentHome({
  services,
  planTitle,
  guidedTitle,
}: {
  services: TierAccess;
  /** Coaching online plan running today. */
  planTitle?: string;
  /** Guided program block running today, e.g. "Hybrid · Blocco 1". */
  guidedTitle?: string;
}) {
  const cards = [
    {
      href: "/area-studente/piano",
      label: "Coaching online",
      title: planTitle ?? "Nessun piano in corso",
      icon: Dumbbell,
      enabled: services.coaching ?? services.plans,
    },
    {
      href: "/area-studente/programma-guidato",
      label: "Programma guidato",
      title: guidedTitle ?? "Nessun programma",
      icon: Layers,
      enabled: services.guided ?? services.plans,
    },
    {
      href: "/area-studente/prenotazioni",
      label: "Allenamento in sede",
      title: "Prenota le lezioni",
      icon: CalendarDays,
      enabled: services.lessons,
    },
  ];
  const cardClass =
    "flex min-h-44 min-w-0 flex-col gap-6 rounded-3xl border p-5 sm:min-h-56 lg:p-7";

  return (
    <div className="grid gap-3 md:grid-cols-3">
      {cards.map(({ href, label, title, icon: Icon, enabled }) => {
        const content = (
          <>
            <div className="flex items-center justify-between gap-2">
              <span className="grid size-11 shrink-0 place-items-center rounded-full border border-foreground/15">
                <Icon
                  className={cn(
                    "size-5",
                    enabled
                      ? "text-[var(--workspace-accent)]"
                      : "text-muted-foreground",
                  )}
                  aria-hidden
                />
              </span>
              <span className="flex items-center gap-2 text-sm/5 text-muted-foreground">
                {enabled ? (
                  <MoveUpRight className="size-5 shrink-0" aria-hidden />
                ) : (
                  <>
                    Non incluso
                    <Lock className="size-5 shrink-0" aria-hidden />
                  </>
                )}
              </span>
            </div>
            <div>
              <h2 className="text-xl/7 font-semibold tracking-tight md:text-lg/7 lg:text-2xl/8">
                {label}
              </h2>
              {enabled && (
                <p className="mt-1 text-base wrap-break-word text-muted-foreground">
                  {title}
                </p>
              )}
            </div>
          </>
        );
        return enabled ? (
          <Link
            key={href}
            href={href}
            className={cn(
              cardClass,
              "bg-card transition-colors hover:border-primary/60",
            )}
          >
            {content}
          </Link>
        ) : (
          <div key={href} className={cn(cardClass, "bg-muted/40")}>
            {content}
          </div>
        );
      })}
    </div>
  );
}

export function StudentCoachingCard({
  coaching,
  today,
  outstanding = 0,
  receipts = [],
  onSubmitReceipt,
}: {
  coaching: StudentCoaching;
  today: string;
  /** Still to pay for online coaching, in cents. */
  outstanding?: number;
  receipts?: Receipt[];
  onSubmitReceipt?: (form: FormData) => Promise<string>;
}) {
  const status = subscriptionStatus(coaching, today);
  const left = daysBetween(today, coaching.endsOn);
  return (
    <section
      aria-labelledby="coaching-online-title"
      className="mt-3 rounded-3xl border bg-card p-5 sm:p-7"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="text-sm text-muted-foreground">Coaching online</p>
        <span className="rounded-full border px-2.5 py-0.5 text-xs font-medium">
          {subscriptionStatusLabels[status]}
        </span>
      </div>
      <h2
        id="coaching-online-title"
        className="mt-1 text-2xl font-semibold tracking-tight"
      >
        Abbonamento {coaching.durationMonths} mesi
      </h2>
      <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-3">
        <div>
          <dt className="text-muted-foreground">Periodo</dt>
          <dd className="font-medium tabular-nums">
            {formatDate(coaching.startsOn)} → {formatDate(coaching.endsOn)}
          </dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Piani inclusi</dt>
          <dd className="font-medium">
            {coaching.durationMonths} piani da quattro settimane
          </dd>
        </div>
        <div>
          <dt className="text-muted-foreground">
            {coaching.coachName ? "Coach" : "Scadenza"}
          </dt>
          <dd className="font-medium">
            {coaching.coachName ||
              (status === "expired" ? "Scaduto" : `Tra ${left} giorni`)}
          </dd>
        </div>
      </dl>
      {coaching.renewedUntil ? (
        <p className="mt-4 text-sm text-muted-foreground">
          Già rinnovato fino al {formatDate(coaching.renewedUntil)}.
        </p>
      ) : (
        status === "expiring" && (
          <p className="mt-4 text-sm text-muted-foreground">
            {left === 0
              ? "L’abbonamento scade oggi."
              : `L’abbonamento scade tra ${left} ${left === 1 ? "giorno" : "giorni"}.`}{" "}
            Contatta il team per il rinnovo.
          </p>
        )
      )}
      {(outstanding > 0 || receipts.length > 0) && (
        <div className="mt-5 space-y-3 border-t pt-4">
          <p className="text-sm">
            <span className="text-muted-foreground">Da saldare: </span>
            <span className="font-semibold tabular-nums">
              {euro(outstanding)}
            </span>
          </p>
          {onSubmitReceipt && outstanding > 0 && (
            <ReceiptForm outstanding={outstanding} onSubmit={onSubmitReceipt} />
          )}
          <ReceiptList receipts={receipts} />
        </div>
      )}
    </section>
  );
}
