/**
 * Prepares a Stripe account for the guided programs: the four products with
 * their price every four weeks, the portal where clients manage their
 * subscription and, with --webhook, the address for the notifications.
 * Running it again changes nothing that is already there.
 *
 *   node --env-file=.env.local tools/stripe/setup.mjs
 *   node --env-file=.env.stripe-live tools/stripe/setup.mjs --live --site https://<dominio> --webhook https://<dominio>/api/stripe/webhook
 */
import Stripe from "stripe";

const amount = 4700;
const programs = {
  hyrox: "Programma Guidato Hyrox",
  hybrid: "Programma Guidato Hybrid",
  "old-school": "Programma Guidato Old School",
  "home-edition": "Programma Guidato Home Edition",
};
export const events = [
  "checkout.session.completed",
  "customer.subscription.created",
  "customer.subscription.updated",
  "customer.subscription.deleted",
  "invoice.paid",
  "invoice.payment_failed",
  "charge.refunded",
];

const key = process.env.STRIPE_SECRET_KEY ?? "";
const live = process.argv.includes("--live");
if (!key) throw new Error("Manca STRIPE_SECRET_KEY.");
if (/^(sk|rk)_live_/.test(key) !== live)
  throw new Error(
    live
      ? "--live richiede una chiave dell’account vero."
      : "Questa è una chiave dell’account vero: aggiungi --live se è voluto.",
  );
const stripe = new Stripe(key);

for (const [category, name] of Object.entries(programs)) {
  const lookup_key = `guided-${category}`;
  const { data } = await stripe.prices.list({ lookup_keys: [lookup_key] });
  const price = data[0];
  if (price) {
    const same =
      price.unit_amount === amount &&
      price.recurring?.interval === "week" &&
      price.recurring.interval_count === 4;
    console.log(`${name}: già presente${same ? "" : ", ma con altri valori!"}`);
    continue;
  }
  const metadata = { guidedCategory: category };
  const product = await stripe.products.create({ name, metadata });
  await stripe.prices.create({
    product: product.id,
    currency: "eur",
    unit_amount: amount,
    recurring: { interval: "week", interval_count: 4 },
    lookup_key,
    metadata,
  });
  console.log(`${name}: creato, ${amount / 100} € ogni 4 settimane`);
}

// The photo shown on the Stripe page: it needs the public address of the CRM.
const site = process.argv[process.argv.indexOf("--site") + 1];
if (process.argv.includes("--site")) {
  for (const category of Object.keys(programs)) {
    const { data } = await stripe.prices.list({
      lookup_keys: [`guided-${category}`],
    });
    if (data[0])
      await stripe.products.update(data[0].product, {
        images: [`${site.replace(/\/$/, "")}/brand/email/${category}.jpg`],
      });
  }
  console.log("Foto dei programmi: aggiornate");
}

const portals = await stripe.billingPortal.configurations.list({
  active: true,
  limit: 100,
});
if (portals.data.some((c) => c.metadata?.key === "italfit-guided"))
  console.log("Portale clienti: già presente");
else {
  await stripe.billingPortal.configurations.create({
    metadata: { key: "italfit-guided" },
    business_profile: { headline: "Il tuo programma guidato Team Italfit" },
    features: {
      invoice_history: { enabled: true },
      payment_method_update: { enabled: true },
      customer_update: {
        enabled: true,
        allowed_updates: ["name", "address", "phone"],
      },
      subscription_cancel: {
        enabled: true,
        mode: "at_period_end",
        cancellation_reason: {
          enabled: true,
          options: [
            "too_expensive",
            "unused",
            "switched_service",
            "missing_features",
            "other",
          ],
        },
      },
      subscription_update: { enabled: false },
    },
  });
  console.log("Portale clienti: creato");
}

const at = process.argv.indexOf("--webhook");
if (at > 0) {
  const url = process.argv[at + 1];
  if (!url?.startsWith("https://"))
    throw new Error("--webhook richiede un indirizzo https.");
  const { data } = await stripe.webhookEndpoints.list({ limit: 100 });
  if (data.some((w) => w.url === url)) console.log("Webhook: già presente");
  else {
    const endpoint = await stripe.webhookEndpoints.create({
      url,
      enabled_events: events,
      description: "CRM Team Italfit: programmi guidati",
      api_version: Stripe.API_VERSION,
    });
    console.log("Webhook creato. Salva su Vercel, Stripe non lo mostra più:");
    console.log(`STRIPE_WEBHOOK_SECRET=${endpoint.secret}`);
  }
}
