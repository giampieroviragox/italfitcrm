import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AuthLayout } from "@/components/layout/auth-layout";
import { supabaseConfigured } from "@/lib/supabase/config";
import { guidedOffers } from "@/modules/crm/guided-offer";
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
  const title = `Programma guidato ${guidedLabel(categoria)}`;
  const offer = guidedOffers[categoria];
  const [onSale, who] = await Promise.all([programsOnSale(), visitor()]);
  const { student } = who;
  const price =
    mayBuy(who) && onSale.includes(categoria)
      ? await guidedPrice(categoria)
      : undefined;
  const live = student && liveSubscription(student);
  return (
    <AuthLayout
      title={title}
      description={offer.summary}
      footer={
        !student && (
          <Link href="/login" className="hover:text-foreground hover:underline">
            Hai già un account? Accedi
          </Link>
        )
      }
    >
      <ul className="mt-4 flex flex-wrap gap-2 text-xs font-medium">
        {offer.facts.map((fact) => (
          <li key={fact} className="rounded-full bg-muted px-2.5 py-1">
            {fact}
          </li>
        ))}
      </ul>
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
          {salesOnTrial() && (
            <p className="mt-6 rounded-[10px] bg-amber-500/10 px-3 py-2.5 text-[13px] leading-5 text-amber-900 dark:text-amber-200">
              Modalità di prova: questa pagina la vede solo il team e non si
              paga davvero. Usa la carta 4242 4242 4242 4242, con una scadenza
              futura e un codice qualsiasi.
            </p>
          )}
          <div className="mt-6 rounded-2xl border p-4">
            <p className="text-2xl font-semibold tracking-tight tabular-nums">
              {euro(price.amount)}
              <span className="text-sm font-normal text-muted-foreground">
                {" "}
                ogni 4 settimane
              </span>
            </p>
            <p className="mt-1 text-sm leading-6 text-muted-foreground">
              A ogni rinnovo si apre il blocco successivo del programma.
            </p>
          </div>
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
        <p className="mt-6 rounded-2xl border border-dashed p-4 text-sm leading-6 text-muted-foreground">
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
    </AuthLayout>
  );
}
