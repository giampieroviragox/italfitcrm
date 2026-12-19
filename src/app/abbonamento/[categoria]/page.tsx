import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Check } from "lucide-react";
import { captionClass, PhotoLayout } from "@/components/layout/photo-layout";
import { supabaseConfigured } from "@/lib/supabase/config";
import { guidedIncludes, guidedOffers } from "@/modules/crm/guided-offer";
import { liveSubscription } from "@/modules/crm/guided-subscriptions";
import { euro } from "@/modules/crm/money";
import { guidedLabel, isGuidedCategory } from "@/modules/crm/plan-cycles";
import { requireAccess } from "@/modules/crm/server/auth";
import type { CrmStudent } from "@/modules/crm/model";
import {
  mayBuy,
  programsOnSale,
  salesOnTrial,
} from "@/modules/crm/server/guided-billing";
import { readStudentScopeForUser } from "@/modules/crm/server/repository";
import { guidedPrice } from "@/modules/crm/server/stripe";
import { SubscribeForm } from "@/modules/crm/subscribe-form";

type Props = { params: Promise<{ categoria: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { categoria } = await params;
  return {
    title: isGuidedCategory(categoria)
      ? `Abbonati a ${guidedLabel(categoria)}`
      : "Programma guidato",
  };
}

/** Who is signed in: a student's subscription goes to their account. */
async function visitor(): Promise<{
  staff?: boolean;
  student?: CrmStudent;
}> {
  if (!supabaseConfigured) return {};
  try {
    const { access, preloaded } = await requireAccess(
      false,
      readStudentScopeForUser,
    );
    return access.role === "student"
      ? {
          student: preloaded?.state.students.find(
            (s) => s.id === access.record_id,
          ),
        }
      : { staff: true };
  } catch {
    return {};
  }
}

/** Public page linked from the website: one for each guided program. */
export default async function SubscribePage({ params }: Props) {
  const { categoria } = await params;
  if (!isGuidedCategory(categoria)) notFound();
  const offer = guidedOffers[categoria];
  const [onSale, who] = await Promise.all([programsOnSale(), visitor()]);
  const { student } = who;
  const price =
    mayBuy(who) && onSale.includes(categoria)
      ? await guidedPrice(categoria)
      : undefined;
  const live = student && liveSubscription(student);
  return (
    <PhotoLayout
      photo={categoria}
      caption={
        <>
          <h1 className={captionClass}>
            <span className="mb-2 block text-base font-semibold tracking-normal sm:text-lg">
              Programma guidato
            </span>
            {guidedLabel(categoria)}
          </h1>
          <ul className="mt-4 hidden flex-wrap gap-x-5 gap-y-1 text-[15px] font-medium text-white/85 sm:flex">
            {offer.facts.map((fact) => (
              <li key={fact}>{fact}</li>
            ))}
          </ul>
        </>
      }
    >
      <p className="pr-10 text-xl leading-snug font-semibold tracking-tight text-balance">
        {offer.summary}
      </p>
      <p className="mt-2 text-sm leading-6 text-muted-foreground sm:hidden">
        {offer.facts
          .map((fact, i) => (i ? fact.toLowerCase() : fact))
          .join(", ")}
      </p>
      {live ? (
        <div className="mt-6 rounded-2xl border p-4 text-sm leading-6">
          <p>
            Hai già un abbonamento a{" "}
            <span className="font-medium">{guidedLabel(live.category)}</span>.
            Si segue un programma alla volta.
          </p>
          <Link
            href="/area-studente/programma-guidato"
            className="mt-2 inline-block font-medium underline underline-offset-4"
          >
            Gestisci l’abbonamento
          </Link>
        </div>
      ) : price ? (
        <>
          <ul className="mt-5 space-y-2.5 text-[15px] leading-6">
            {[...guidedIncludes, ...offer.includes].map((item) => (
              <li key={item} className="flex gap-3">
                <Check
                  className="mt-1 size-4 shrink-0 text-primary"
                  strokeWidth={3}
                  aria-hidden
                />
                {item}
              </li>
            ))}
          </ul>
          <p className="mt-6 flex flex-wrap items-baseline gap-x-2 border-t pt-6 tabular-nums">
            <span className="text-4xl font-extrabold tracking-[-0.045em]">
              {euro(price.amount)}
            </span>
            <span className="text-[15px] text-muted-foreground">
              ogni 4 settimane
            </span>
          </p>
          {salesOnTrial() && (
            <p className="mt-4 rounded-[10px] bg-amber-500/10 px-3 py-2.5 text-[13px] leading-5 text-amber-900 dark:text-amber-200">
              Modalità di prova: questa pagina la vede solo il team e non si
              paga davvero. Usa la carta 4242 4242 4242 4242, con una scadenza
              futura e un codice qualsiasi.
            </p>
          )}
          <SubscribeForm
            category={categoria}
            price={euro(price.amount)}
            termsUrl={process.env.GUIDED_TERMS_URL || undefined}
            student={
              student && {
                name: `${student.firstName} ${student.lastName}`.trim(),
                email: student.email,
              }
            }
          />
        </>
      ) : (
        <p className="mt-6 border-t pt-6 text-[15px] leading-6 text-muted-foreground">
          Questo programma non è ancora disponibile. Scrivi a{" "}
          <a
            href="mailto:info@teamitalfit.com"
            className="text-foreground underline underline-offset-4"
          >
            info@teamitalfit.com
          </a>{" "}
          per sapere quando parte.
        </p>
      )}
      {!student && (
        <p className="mt-6 text-center text-sm text-muted-foreground">
          <Link href="/login" className="hover:text-foreground hover:underline">
            Hai già un account? Accedi
          </Link>
        </p>
      )}
    </PhotoLayout>
  );
}
