"use client";

import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { CheckboxControl } from "@/components/ui/checkbox-control";
import { requestJson } from "@/lib/request-json";
import type { GuidedCategory } from "./plan-cycles";
import { Field, FormError, control } from "./ui";

/** Reads the address of the Stripe page and goes there. */
export async function openStripe(url: string, body: unknown) {
  const answer = (await requestJson(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  })) as { url?: unknown };
  if (typeof answer.url !== "string" || !answer.url.startsWith("https://"))
    throw new Error("Pagina di pagamento non disponibile. Riprova tra poco.");
  window.location.assign(answer.url);
}

export function SubscribeForm({
  category,
  price,
  student,
  termsUrl,
}: {
  category: GuidedCategory;
  /** Already formatted, e.g. «47,00 €». */
  price: string;
  /** Signed in: the account is already known. */
  student?: { name: string; email: string };
  termsUrl?: string;
}) {
  const [pending, setPending] = useState(false),
    [accepted, setAccepted] = useState(false),
    [error, setError] = useState("");
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!accepted) return setError("Conferma le condizioni dell’abbonamento.");
    const form = new FormData(event.currentTarget);
    setPending(true);
    setError("");
    try {
      await openStripe("/api/abbonamento", {
        category,
        accepted,
        ...(student
          ? {}
          : {
              firstName: form.get("firstName"),
              lastName: form.get("lastName"),
              email: form.get("email"),
            }),
      });
    } catch (e) {
      setError((e as Error).message);
      setPending(false);
    }
  };
  return (
    <form onSubmit={(e) => void submit(e)} className="mt-6 space-y-4">
      {student ? (
        <p className="rounded-[10px] bg-muted px-3 py-2.5 text-sm">
          L’abbonamento sarà collegato al tuo account:{" "}
          <span className="font-medium">{student.name}</span>, {student.email}.
        </p>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Nome">
              <input
                className={control}
                name="firstName"
                autoComplete="given-name"
                maxLength={80}
                required
              />
            </Field>
            <Field label="Cognome">
              <input
                className={control}
                name="lastName"
                autoComplete="family-name"
                maxLength={80}
                required
              />
            </Field>
          </div>
          <Field
            label="Email"
            hint="Qui ricevi il link per entrare: controlla che sia giusta."
          >
            <input
              className={control}
              type="email"
              name="email"
              autoComplete="email"
              maxLength={200}
              required
            />
          </Field>
        </>
      )}
      <div className="flex items-start gap-3 text-[13px] leading-5">
        <CheckboxControl
          id="accepted"
          checked={accepted}
          onChange={(e) => setAccepted(e.target.checked)}
          className="mt-0.5 shrink-0"
        />
        <label htmlFor="accepted">
          Ho capito che pago {price} oggi e poi ogni 4 settimane, in automatico,
          finché non disdico
          {termsUrl && (
            <>
              , e accetto le{" "}
              <a
                href={termsUrl}
                target="_blank"
                rel="noreferrer"
                className="underline underline-offset-4"
              >
                condizioni di vendita
              </a>
            </>
          )}
          .
        </label>
      </div>
      <FormError message={error} />
      <Button type="submit" size="lg" disabled={pending} className="w-full">
        {pending ? "Apro il pagamento…" : "Vai al pagamento"}
      </Button>
      <p className="text-center text-xs text-balance text-muted-foreground">
        Pagamento con carta su Stripe. Disdici quando vuoi dalla tua area.
      </p>
    </form>
  );
}
