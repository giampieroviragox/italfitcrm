import { syncSubscription } from "@/modules/crm/server/guided-billing";
import {
  eventSubscription,
  readEvent,
  stripeReady,
} from "@/modules/crm/server/stripe";

const headers = { "Cache-Control": "no-store" };

/**
 * Stripe notifications about the subscriptions to the guided programs. Every
 * call carries the signature made with STRIPE_WEBHOOK_SECRET. What is not a
 * guided program (e.g. payments of the website) answers 200 and is ignored; an
 * error answers 503, so that Stripe tries again.
 */
export async function POST(request: Request) {
  const signature = request.headers.get("stripe-signature");
  if (!signature || !stripeReady() || !process.env.STRIPE_WEBHOOK_SECRET)
    return new Response(null, { status: 401, headers });
  let event;
  try {
    event = readEvent(await request.text(), signature);
  } catch {
    return new Response(null, { status: 401, headers });
  }
  try {
    const found = await eventSubscription(event);
    if (!found) return Response.json({ ignored: true }, { headers });
    const result = await syncSubscription(found.id, {
      refunded: found.refunded,
      paid: event.type === "invoice.paid",
    });
    if (!("ignored" in result))
      console.info("Abbonamento aggiornato da Stripe", {
        event: event.type,
        subscription: found.id,
        ...result,
      });
    return Response.json(result, { headers });
  } catch (e) {
    console.error("Avviso di Stripe non elaborato", {
      event: event.type,
      id: event.id,
      error: (e as Error).message,
    });
    return new Response(null, { status: 503, headers });
  }
}
