import {
  hasPrograms,
  isPaidOrder,
  parseShopOrder,
} from "@/modules/crm/shop-orders";
import { validShopSignature } from "@/modules/crm/shop-signature";
import { applyPaidShopOrder } from "@/modules/crm/server/shop-webhook";

const headers = { "Cache-Control": "no-store" };
const maxBody = 200_000;

/**
 * WooCommerce webhook «Ordine aggiornato» (topic order.updated): a paid
 * order for a program creates the client in the CRM; merchandise is ignored.
 * Every call must carry the signature made with WOOCOMMERCE_WEBHOOK_SECRET.
 *
 * WooCommerce disables a webhook after repeated failures, so only temporary
 * problems answer with an error (and are retried); the rest answer 200.
 */
export async function POST(request: Request) {
  const body = await request.text();
  if (body.length > maxBody)
    return Response.json({ ignored: "too-large" }, { status: 413, headers });
  // The ping WooCommerce sends when the webhook is saved: unsigned form data.
  if (/^webhook_id=\d+$/.test(body.trim()))
    return Response.json({ ok: true }, { headers });
  if (
    !validShopSignature(
      body,
      request.headers.get("x-wc-webhook-signature"),
      process.env.WOOCOMMERCE_WEBHOOK_SECRET ?? "",
    )
  )
    return new Response(null, { status: 401, headers });
  let order;
  try {
    order = parseShopOrder(JSON.parse(body));
  } catch {
    order = null;
  }
  if (!order) return Response.json({ ignored: "invalid" }, { headers });
  if (!isPaidOrder(order))
    return Response.json({ ignored: "not-paid" }, { headers });
  if (!hasPrograms(order)) {
    // Logged, so a new service missing from the product list can be found.
    console.info("Ordine dal sito senza programmi", {
      order: order.id,
      products: order.items.map((i) => i.productId),
    });
    return Response.json({ ignored: "no-programs" }, { headers });
  }
  try {
    const outcome = await applyPaidShopOrder(order);
    console.info("Ordine dal sito registrato", {
      order: order.id,
      created: outcome.created,
      subscriptions: outcome.subscriptions,
      guided: outcome.guided,
      unknown: outcome.unknown.length,
      invite: outcome.invite,
    });
    return Response.json(outcome, { headers });
  } catch (e) {
    console.error("Ordine dal sito non registrato", {
      order: order.id,
      error: (e as Error).message,
    });
    return new Response(null, { status: 503, headers });
  }
}
