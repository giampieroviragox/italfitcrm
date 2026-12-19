import type { Metadata } from "next";
import Link from "next/link";
import { AuthLayout } from "@/components/layout/auth-layout";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = { title: "Abbonamento attivo" };

const steps = [
  ["Apri l’email", "Te l’abbiamo appena mandata: arriva in pochi minuti."],
  ["Scegli la password", "Dal pulsante che trovi nel messaggio."],
  ["Allenati", "Il tuo blocco è già in «Programma guidato»."],
] as const;

/** Where Stripe sends back who has just paid. */
export default function ThanksPage() {
  return (
    <AuthLayout
      title="Abbonamento attivo"
      description="Il pagamento è andato a buon fine e il tuo programma ti aspetta."
      photo="benvenuto"
      caption="Sei dei nostri."
    >
      <ol className="mt-7 space-y-5">
        {steps.map(([title, text], i) => (
          <li key={title} className="flex gap-4">
            <span className="grid size-8 shrink-0 place-items-center rounded-full bg-primary text-sm font-bold text-primary-foreground tabular-nums">
              {i + 1}
            </span>
            <div className="pt-1">
              <p className="font-semibold">{title}</p>
              <p className="text-sm leading-6 text-muted-foreground">{text}</p>
            </div>
          </li>
        ))}
      </ol>
      <p className="mt-7 border-t pt-5 text-sm leading-6 text-muted-foreground">
        Non la trovi? Guarda nello spam oppure usa{" "}
        <Link
          href="/recupera-password"
          className="text-foreground underline underline-offset-4"
        >
          Password dimenticata
        </Link>{" "}
        con la stessa email dell’acquisto.
      </p>
      <Button asChild size="lg" variant="outline" className="mt-5 w-full">
        <Link href="/login">Ho già un account: entra</Link>
      </Button>
    </AuthLayout>
  );
}
