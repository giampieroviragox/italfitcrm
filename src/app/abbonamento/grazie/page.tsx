import type { Metadata } from "next";
import Link from "next/link";
import { AuthLayout } from "@/components/layout/auth-layout";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = { title: "Abbonamento attivo" };

/** Where Stripe sends back who has just paid. */
export default function ThanksPage() {
  return (
    <AuthLayout
      title="Ci sei: abbonamento attivo"
      description="Il pagamento è andato a buon fine e il tuo primo blocco ti aspetta."
    >
      <ol className="mt-6 list-decimal space-y-2 pl-5 text-sm leading-6">
        <li>Apri l’email che ti abbiamo mandato: arriva in pochi minuti.</li>
        <li>Scegli la password dal link.</li>
        <li>Trovi gli allenamenti in «Programma guidato».</li>
      </ol>
      <p className="mt-4 text-sm leading-6 text-muted-foreground">
        Non la vedi? Controlla lo spam oppure usa{" "}
        <Link
          href="/recupera-password"
          className="text-foreground underline underline-offset-4"
        >
          Password dimenticata
        </Link>{" "}
        con la stessa email dell’acquisto.
      </p>
      <Button asChild size="lg" className="mt-6 w-full">
        <Link href="/login">Ho già un account: entra</Link>
      </Button>
    </AuthLayout>
  );
}
