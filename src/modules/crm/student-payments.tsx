"use client";
import { formatDate } from "@/lib/format";
import {
  advanceAmount,
  emptyWallet,
  outstandingAmount,
  paidAmount,
  type ReceiptSubject,
} from "./lesson-wallet";
import { euro } from "./money";
import { ReceiptForm, ReceiptList } from "./receipts-view";
import type { StudentPortalData } from "./student-portal-model";

/** What a student can pay for: the services they have or used to have. */
export function paymentSubjects(data: StudentPortalData): ReceiptSubject[] {
  return [
    ...(data.services.lessons || data.lessonWallet
      ? (["lessons", "pack"] as const)
      : []),
    ...((data.services.coaching ?? data.services.plans) ||
    data.coaching ||
    data.coachingOutstanding
      ? (["coaching"] as const)
      : []),
  ];
}

const romeDay = (iso: string) =>
  new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Rome" }).format(
    new Date(iso),
  );

/** Payments of the student: what is open, a receipt to send and its outcome. */
export function StudentPayments({
  data,
  onSubmit,
}: {
  data: StudentPortalData;
  onSubmit: (form: FormData) => Promise<string>;
}) {
  const wallet = data.lessonWallet ?? emptyWallet;
  const coaching = data.coachingOutstanding ?? 0;
  const advance = advanceAmount(wallet);
  const open = [
    { id: "coaching", label: "Coaching online", amount: coaching },
    ...wallet.credits.map((c) => ({
      id: c.id,
      label: `${c.name} · ${formatDate(romeDay(c.purchasedAt))}`,
      amount: c.price - paidAmount(c),
    })),
    ...wallet.lessons.map((l) => ({
      id: l.id,
      label: `${l.title} · ${formatDate(romeDay(l.startsAt))}`,
      amount: l.price - paidAmount(l),
    })),
  ].filter((item) => item.amount > 0);
  const receipts = [...(wallet.receipts ?? []), ...(data.onlineReceipts ?? [])];
  return (
    <div className="space-y-6">
      <section className="rounded-3xl border bg-card p-5 sm:p-7">
        <p className="text-sm text-muted-foreground">Da saldare</p>
        <p className="text-3xl font-bold tracking-tight tabular-nums">
          {euro(outstandingAmount(wallet) + coaching)}
        </p>
        {advance > 0 && (
          <p className="mt-1 text-sm text-muted-foreground">
            Hai un acconto di {euro(advance)}: si userà per le prossime voci.
          </p>
        )}
        {open.length > 0 && (
          <ul className="mt-4 divide-y border-t text-sm">
            {open.map((item) => (
              <li key={item.id} className="flex justify-between gap-3 py-2.5">
                <span className="min-w-0">{item.label}</span>
                <span className="font-medium whitespace-nowrap tabular-nums">
                  {euro(item.amount)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
      <ReceiptForm subjects={paymentSubjects(data)} onSubmit={onSubmit} />
      {receipts.length > 0 && (
        <section aria-labelledby="receipts-title" className="space-y-3">
          <h2
            id="receipts-title"
            className="text-xl font-bold tracking-tight sm:text-2xl"
          >
            Le tue ricevute
          </h2>
          <ReceiptList receipts={receipts} />
        </section>
      )}
    </div>
  );
}
