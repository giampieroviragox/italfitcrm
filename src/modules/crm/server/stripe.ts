import "server-only";
import Stripe from "stripe";
import { appUrl } from "@/lib/supabase/config";
import type { BillingDetails } from "../billing-details";
import {
  priceLookupKey,
  type StripeSubscriptionData,
} from "../guided-subscriptions";
import {
  guidedLabel,
  isGuidedCategory,
  type GuidedCategory,
} from "../plan-cycles";

/** Calls to Stripe: nothing here reads or writes the CRM. */
let client: Stripe | undefined;
export const stripeReady = () => Boolean(process.env.STRIPE_SECRET_KEY);
export function stripe() {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) throw new Error("Stripe non configurato.");
  return (client ??= new Stripe(key, {
    maxNetworkRetries: 2,
    timeout: 20_000,
    appInfo: { name: "Team Italfit CRM" },
  }));
}

/** The price on sale for a program, found by its lookup key. */
export async function guidedPrice(category: GuidedCategory) {
  const { data } = await stripe().prices.list({
    lookup_keys: [priceLookupKey(category)],
    active: true,
    limit: 1,
  });
  const price = data[0];
  return price?.unit_amount
    ? { id: price.id, amount: price.unit_amount }
    : undefined;
}

export interface Buyer {
  email: string;
  firstName: string;
  lastName: string;
  /** Only for a student known by the server, never from the form. */
  studentId?: string;
  customerId?: string;
}
/** The Stripe page where the subscription is paid. */
export async function createCheckout(category: GuidedCategory, buyer: Buyer) {
  const price = await guidedPrice(category);
  if (!price) throw new Error("Prezzo del programma non trovato su Stripe.");
  const metadata = {
    guidedCategory: category,
    firstName: buyer.firstName,
    lastName: buyer.lastName,
    ...(buyer.studentId ? { studentId: buyer.studentId } : {}),
  };
  const session = await stripe().checkout.sessions.create({
    mode: "subscription",
    locale: "it",
    branding_settings: {
      display_name: "Team Italfit",
      font_family: "inter",
      border_style: "rounded",
      button_color: "#c5262d",
      background_color: "#ffffff",
      // Stripe downloads the logo: it needs the public address.
      ...(appUrl().startsWith("https://")
        ? {
            icon: {
              type: "url" as const,
              url: `${appUrl()}/icons/icon-512.png`,
            },
          }
        : {}),
    },
    line_items: [{ price: price.id, quantity: 1 }],
    allowed_payment_method_types: ["card"],
    ...(buyer.customerId
      ? {
          customer: buyer.customerId,
          customer_update: { address: "auto", name: "auto" },
        }
      : { customer_email: buyer.email }),
    billing_address_collection: "required",
    phone_number_collection: { enabled: true },
    custom_fields: [
      {
        key: "codicefiscale",
        label: { type: "custom", custom: "Codice fiscale" },
        type: "text",
        text: { minimum_length: 11, maximum_length: 16 },
      },
    ],
    metadata,
    subscription_data: {
      metadata,
      description: `Programma guidato ${guidedLabel(category)}`,
    },
    success_url: `${appUrl()}/abbonamento/grazie`,
    cancel_url: `${appUrl()}/abbonamento/${category}`,
  });
  if (!session.url) throw new Error("Pagina di pagamento non disponibile.");
  return session.url;
}

const portalKey = "italfit-guided";
let portalId: string | undefined;
/** What a client can do by themselves; made by `tools/stripe/setup.mjs`. */
async function portalConfiguration() {
  if (portalId) return portalId;
  const { data } = await stripe().billingPortal.configurations.list({
    active: true,
    limit: 100,
  });
  portalId = data.find((c) => c.metadata?.key === portalKey)?.id;
  if (!portalId) throw new Error("Portale clienti Stripe non configurato.");
  return portalId;
}
export type ManageAction = "manage" | "card" | "cancel" | "pay";
/** A page of Stripe where the student manages their subscription. */
export async function managePage(
  subscription: { id: string; customerId: string },
  action: ManageAction,
) {
  if (action === "pay") {
    // The unpaid invoice: paying it there also saves the new card.
    const { data } = await stripe().invoices.list({
      subscription: subscription.id,
      status: "open",
      limit: 1,
    });
    if (data[0]?.hosted_invoice_url) return data[0].hosted_invoice_url;
  }
  const back = `${appUrl()}/area-studente/programma-guidato?stripe=1`;
  const session = await stripe().billingPortal.sessions.create({
    customer: subscription.customerId,
    configuration: await portalConfiguration(),
    locale: "it",
    return_url: back,
    ...(action === "cancel"
      ? {
          flow_data: {
            type: "subscription_cancel",
            subscription_cancel: { subscription: subscription.id },
            after_completion: {
              type: "redirect",
              redirect: { return_url: back },
            },
          },
        }
      : action === "card"
        ? {
            flow_data: {
              type: "payment_method_update",
              after_completion: {
                type: "redirect",
                redirect: { return_url: back },
              },
            },
          }
        : {}),
  });
  return session.url;
}

const iso = (seconds: number) => new Date(seconds * 1000).toISOString();
const idOf = (v: string | { id: string } | null | undefined) =>
  typeof v === "string" ? v : v?.id;

/** Codice fiscale and address typed at the Stripe checkout. */
function checkoutBilling(
  session: Stripe.Checkout.Session | undefined,
): BillingDetails | undefined {
  const customer = session?.customer_details;
  const a = customer?.address;
  if (!customer || !a) return undefined;
  const taxCode = session.custom_fields
    .find((f) => f.key === "codicefiscale")
    ?.text?.value?.replace(/\s/g, "")
    .toUpperCase()
    .slice(0, 32);
  const line = [a.line1, a.line2].filter(Boolean).join(", ");
  return {
    name: (customer.name ?? "").slice(0, 200),
    ...(taxCode ? { taxCode } : {}),
    address: line.slice(0, 400),
    postcode: (a.postal_code ?? "").slice(0, 20),
    city: (a.city ?? "").slice(0, 120),
    province: (a.state ?? "").slice(0, 80),
    country: (a.country ?? "").slice(0, 2).toUpperCase(),
  };
}

const statuses: Partial<
  Record<Stripe.Subscription.Status, StripeSubscriptionData["status"]>
> = {
  active: "active",
  // A renewal moved forward is a "trial" for Stripe.
  trialing: "active",
  past_due: "past_due",
  unpaid: "past_due",
  paused: "past_due",
  canceled: "ended",
};

/**
 * Everything the CRM keeps of a subscription, read again from Stripe: the
 * notifications only say that something changed, so their order never matters.
 * Undefined for what is not a guided program or was never paid.
 */
export async function readSubscription(
  id: string,
  refundedInvoice?: { id: string; refunds: Stripe.Refund[] },
): Promise<StripeSubscriptionData | undefined> {
  const s = stripe();
  const sub = await s.subscriptions.retrieve(id, { expand: ["customer"] });
  const item = sub.items.data[0];
  const category =
    item?.price.metadata.guidedCategory ?? sub.metadata.guidedCategory;
  const status = statuses[sub.status];
  if (!item || !status || !isGuidedCategory(category)) return undefined;
  const [invoices, sessions] = await Promise.all([
    s.invoices.list({ subscription: id, status: "paid", limit: 100 }),
    s.checkout.sessions.list({ subscription: id, limit: 1 }),
  ]);
  const customer = sub.customer;
  if (typeof customer === "string" || customer.deleted) return undefined;
  const session = sessions.data[0];
  const billing = checkoutBilling(session);
  const phone = session?.customer_details?.phone ?? customer.phone;
  const ends =
    sub.cancel_at ??
    (sub.cancel_at_period_end ? item.current_period_end : null);
  return {
    id: sub.id,
    customerId: customer.id,
    category,
    status,
    startedAt: iso(sub.start_date),
    periodEnd: iso(item.current_period_end),
    ...(ends ? { endsAt: iso(ends) } : {}),
    ...(sub.ended_at ? { endedAt: iso(sub.ended_at) } : {}),
    price: item.price.unit_amount ?? 0,
    payments: invoices.data
      // Moving a renewal makes an invoice of zero: not a payment.
      .filter((i) => i.id && i.amount_paid > 0)
      .map((i) => ({
        id: i.id!,
        amount: i.amount_paid,
        date: iso(i.status_transitions.paid_at ?? i.created),
        ...(refundedInvoice?.id === i.id
          ? {
              refunds: refundedInvoice.refunds.map((r) => ({
                id: r.id,
                amount: r.amount,
                date: iso(r.created),
              })),
            }
          : {}),
      })),
    buyer: {
      ...(sub.metadata.studentId ? { studentId: sub.metadata.studentId } : {}),
      email: customer.email ?? session?.customer_details?.email ?? "",
      firstName: (sub.metadata.firstName ?? "").slice(0, 80),
      lastName: (sub.metadata.lastName ?? "").slice(0, 80),
      ...(phone ? { phone } : {}),
      ...(billing ? { billing } : {}),
    },
  };
}

/** Moves the next charge; the weeks in between are not charged. */
export const moveRenewal = (id: string, to: string) =>
  stripe().subscriptions.update(id, {
    trial_end: Math.floor(Date.parse(to) / 1000),
    proration_behavior: "none",
  });

/** Cards only; the one used to pay a failed renewal stays for the next ones. */
export const keepCard = (id: string) =>
  stripe().subscriptions.update(id, {
    payment_settings: {
      save_default_payment_method: "on_subscription",
      payment_method_types: ["card"],
    },
  });

export const readEvent = (body: string, signature: string) =>
  stripe().webhooks.constructEvent(
    body,
    signature,
    process.env.STRIPE_WEBHOOK_SECRET ?? "",
  );

/** The subscription an event is about, with the refunds it brings. */
export async function eventSubscription(event: Stripe.Event): Promise<
  | {
      id: string;
      refunded?: { id: string; refunds: Stripe.Refund[] };
    }
  | undefined
> {
  switch (event.type) {
    case "customer.subscription.created":
    case "customer.subscription.updated":
    case "customer.subscription.deleted":
      return { id: event.data.object.id };
    case "checkout.session.completed": {
      const id = idOf(event.data.object.subscription);
      return id ? { id } : undefined;
    }
    case "invoice.paid":
    case "invoice.payment_failed": {
      const id = idOf(
        event.data.object.parent?.subscription_details?.subscription,
      );
      return id ? { id } : undefined;
    }
    case "charge.refunded": {
      const intent = idOf(event.data.object.payment_intent);
      if (!intent) return undefined;
      const { data } = await stripe().invoicePayments.list({
        payment: { type: "payment_intent", payment_intent: intent },
        expand: ["data.invoice"],
        limit: 1,
      });
      const invoice = data[0]?.invoice;
      if (!invoice || typeof invoice === "string" || invoice.deleted)
        return undefined;
      const id = idOf(invoice.parent?.subscription_details?.subscription);
      if (!id) return undefined;
      const refunds = await stripe().refunds.list({
        payment_intent: intent,
        limit: 100,
      });
      return {
        id,
        refunded: {
          id: invoice.id!,
          refunds: refunds.data.filter((r) => r.status === "succeeded"),
        },
      };
    }
    default:
      return undefined;
  }
}
