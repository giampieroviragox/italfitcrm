import { archivedOf } from "./archived-records.ts";
import {
  latestBilling,
  orderBilling,
  type BillingDetails,
} from "./billing-details.ts";
import { z } from "zod";
import { validDate, type CrmState, type CrmStudent } from "./model.ts";
import {
  coachingPrices,
  defaultEndDate,
  type CoachingDuration,
  type OnlineSubscription,
} from "./online-coaching.ts";
import {
  guidedCategories,
  guidedLabel,
  shiftDay,
  type GuidedCategory,
  type GuidedEnrollment,
} from "./plan-cycles.ts";
import { studentTierIds } from "./student-tiers.ts";

/**
 * Purchases on the website (WooCommerce). Every paid order creates or updates
 * the client's record with the tier of what was bought: an online coaching
 * package, the enrollment in a guided program or merchandise, already paid.
 * The automatic invite that follows is paused until SHOP_AUTO_INVITE=true
 * (decided by the user on 14/12/2026).
 */

/**
 * What a client bought on the website, one entry per order: it keeps the same
 * order from being applied twice and holds the payments of guided programs and
 * merchandise (those of coaching packages are on the subscription).
 */
export const shopPurchases = z
  .array(
    z.object({
      orderId: z.string().min(1).max(40),
      paidOn: z.string().refine(validDate, "Data non valida."),
      items: z
        .array(
          z.object({
            name: z.string().max(200),
            amount: z.number().int().min(0).max(10_000_000),
            /** Set when the item is a guided program. */
            guided: z
              .enum(
                guidedCategories.map((c) => c.id) as [
                  GuidedCategory,
                  ...GuidedCategory[],
                ],
              )
              .optional(),
            /** Set for merchandise and its shipping. */
            merchandise: z.literal(true).optional(),
          }),
        )
        .max(200),
    }),
  )
  .max(500);
export type ShopPurchase = z.infer<typeof shopPurchases>[number];
export const shopName = "Sito Team Italfit";
/** Time of a website payment: midday in Rome on the day it was made. */
export const shopPaymentDate = (paidOn: string) => `${paidOn}T11:00:00.000Z`;
/** Payments of guided programs bought on the website. */
export const guidedPayments = (student: Pick<CrmStudent, "shopPurchases">) =>
  (student.shopPurchases ?? []).flatMap((p) =>
    p.items.flatMap((i) =>
      i.guided && i.amount
        ? [
            {
              date: shopPaymentDate(p.paidOn),
              amount: i.amount,
              item: `Programma guidato ${guidedLabel(i.guided)}`,
            },
          ]
        : [],
    ),
  );

/** Payments of merchandise, one per order: kept apart from the programs. */
export const merchandisePayments = (
  student: Pick<CrmStudent, "shopPurchases">,
) =>
  (student.shopPurchases ?? []).flatMap((p) => {
    const items = p.items.filter((i) => i.merchandise);
    const amount = items.reduce((sum, i) => sum + i.amount, 0);
    return amount
      ? [
          {
            date: shopPaymentDate(p.paidOn),
            amount,
            item: items.map((i) => i.name).join(", "),
          },
        ]
      : [];
  });

export interface ShopOrder {
  id: string;
  status: string;
  /** Day the payment was received (Europe/Rome), when paid. */
  paidOn?: string;
  email: string;
  firstName: string;
  lastName: string;
  phone: string;
  /** Tax code and address for the invoice. */
  billing?: BillingDetails;
  /** Shipping paid, VAT included. */
  shipping: number;
  items: {
    productId: string;
    name: string;
    sku: string;
    quantity: number;
    total: number;
  }[];
}

const romeDay = (iso: string) =>
  new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Rome" }).format(
    new Date(iso),
  );
const text = (v: unknown, max = 200) =>
  typeof v === "string" ? v.trim().slice(0, max) : "";
const money = (v: unknown) => {
  const n = typeof v === "number" ? v : Number.parseFloat(text(v));
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : 0;
};

/** The fields we use from a WooCommerce order (REST API v3 / webhook payload). */
export function parseShopOrder(body: unknown): ShopOrder | null {
  if (!body || typeof body !== "object") return null;
  const o = body as Record<string, unknown>;
  const billing = (o.billing ?? {}) as Record<string, unknown>;
  const id = o.id;
  const email = text(billing.email).toLowerCase();
  if (
    (typeof id !== "number" && typeof id !== "string") ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
  )
    return null;
  const paid = text(o.date_paid_gmt) || text(o.date_paid);
  const details = orderBilling(o);
  const paidAt = paid ? `${paid.replace(/Z$/, "")}Z` : "";
  return {
    id: String(id).slice(0, 40),
    status: text(o.status, 40),
    ...(paidAt && Number.isFinite(Date.parse(paidAt))
      ? { paidOn: romeDay(paidAt) }
      : {}),
    email,
    firstName: text(billing.first_name, 80),
    lastName: text(billing.last_name, 80),
    phone: text(billing.phone, 40),
    ...(details ? { billing: details } : {}),
    shipping: money(o.shipping_total) + money(o.shipping_tax),
    items: (Array.isArray(o.line_items) ? o.line_items : []).map((raw) => {
      const item = (raw ?? {}) as Record<string, unknown>;
      return {
        productId: String(item.product_id ?? ""),
        name: text(item.name),
        sku: text(item.sku, 80),
        quantity: Math.max(1, Math.trunc(Number(item.quantity)) || 1),
        total: money(item.total) + money(item.total_tax),
      };
    }),
  };
}

/** Paid orders only: WooCommerce marks them «processing» or «completed». */
export const isPaidOrder = (order: ShopOrder) =>
  (order.status === "processing" || order.status === "completed") &&
  Boolean(order.paidOn);

/**
 * Website products that are services, by WooCommerce product ID: the ID stays
 * the same when a product is renamed. Read from the shop on 18/12/2026.
 */
const coachingProducts: Record<string, CoachingDuration> = {
  "3443": 3,
  "3445": 6,
  "3447": 12,
};
const guidedProducts: Record<string, GuidedCategory> = {
  "3441": "hyrox",
  "3439": "hybrid",
  "3438": "old-school",
  "3436": "home-edition",
};

type ShopItem = Pick<ShopOrder["items"][number], "productId" | "name" | "sku">;
const itemLabel = (item: ShopItem) => `${item.name} ${item.sku}`.toLowerCase();
const coachingLabel = /percorso\s+personalizzat|coaching\s+online/;

/**
 * Length of an online coaching package, from the product ID or, for a product
 * added later, from its name («Percorso personalizzato – 3 mesi», «Coaching
 * online annuale»).
 */
export function coachingMonths(item: ShopItem): CoachingDuration | null {
  const known = coachingProducts[item.productId];
  if (known) return known;
  const label = itemLabel(item);
  if (!coachingLabel.test(label)) return null;
  if (/\b12\s*mesi\b|annual/.test(label)) return 12;
  if (/\b6\s*mesi\b|semestral/.test(label)) return 6;
  if (/\b3\s*mesi\b|trimestral/.test(label)) return 3;
  return null;
}

const guidedName = /programma\s+guidato/;
/** Category of a guided program, from the product ID or, if new, its name. */
export function guidedProgram(item: ShopItem): GuidedCategory | null {
  const known = guidedProducts[item.productId];
  if (known) return known;
  const label = itemLabel(item);
  if (!guidedName.test(label)) return null;
  if (/hyrox/.test(label)) return "hyrox";
  if (/ibrid|hybrid/.test(label)) return "hybrid";
  if (/old\s*school/.test(label)) return "old-school";
  if (/home\s*edition/.test(label)) return "home-edition";
  return null;
}

const isGuided = (item: ShopItem) =>
  Boolean(guidedProgram(item)) || guidedName.test(itemLabel(item));
/** Coaching and guided programs; everything else is merchandise. */
const isProgram = (item: ShopItem) =>
  Boolean(coachingMonths(item)) ||
  coachingLabel.test(itemLabel(item)) ||
  isGuided(item);

/**
 * Tier of who bought merchandise: it gives no service, so whoever has only this
 * one never needs an account.
 */
export const merchandiseTierId = "merchandising";

/** First Monday on or after a day: new cycles start on Mondays. */
export function nextMonday(day: string) {
  const weekday = new Date(`${day}T12:00:00Z`).getUTCDay();
  return shiftDay(day, (8 - weekday) % 7);
}

export interface ShopOrderResult {
  state: CrmState;
  studentId: string;
  created: boolean;
  /** The order was applied before: at most the billing data is corrected. */
  already: boolean;
  /** Packages recorded now. */
  subscriptions: OnlineSubscription[];
  /** Guided programs bought now, with the day they start from. */
  guided: GuidedEnrollment[];
  /** Programs the CRM cannot record by itself: the staff completes the record. */
  unknown: string[];
  /** Merchandise bought now. */
  merchandise: string[];
}

/** An order already applied, changed on the website: only the latest counts. */
function withCorrectedBilling(
  state: CrmState,
  student: CrmStudent,
  order: ShopOrder,
): CrmState {
  const newer = student.shopPurchases?.some((p) => p.paidOn > order.paidOn!);
  const billing = latestBilling(student.billingDetails, order.billing);
  if (
    newer ||
    !billing ||
    JSON.stringify(billing) === JSON.stringify(student.billingDetails)
  )
    return state;
  return {
    ...state,
    students: state.students.map((s) =>
      s.id === student.id ? { ...s, billingDetails: billing } : s,
    ),
  };
}

/**
 * Applies a paid order: finds the client by email (or creates the record) and
 * gives the tiers of what was bought. A coaching package is recorded as paid on
 * the order day and starts on the next Monday, after the end of any package
 * already running. A guided program enrolls the client from the order day, at
 * the Base level; who already follows it keeps their enrollment. Merchandise,
 * with its shipping, is only recorded as a purchase. Applying the same order twice changes nothing but the
 * billing data, when the team corrected it on the website.
 */
export function applyShopOrder(
  state: CrmState,
  order: ShopOrder,
  options: { coachId: string; coachName: string; now: Date },
): ShopOrderResult {
  if (!isPaidOrder(order)) throw new Error("Ordine non pagato.");
  const paidOn = order.paidOn!;
  if (!order.items.length) throw new Error("Ordine senza prodotti.");
  const items = order.items.filter(isProgram);
  const goods = order.items.filter((i) => !isProgram(i));
  const old = state.students.find((s) => s.email.toLowerCase() === order.email);
  if (
    old?.shopPurchases?.some((p) => p.orderId === order.id) ||
    old?.onlineSubscriptions?.some((s) => s.orderId === order.id) ||
    // An archived package was still bought with this order.
    (old &&
      archivedOf(old, "subscription").some(
        (r) => r.record.orderId === order.id,
      ))
  )
    return {
      state: withCorrectedBilling(state, old, order),
      studentId: old.id,
      created: false,
      already: true,
      subscriptions: [],
      guided: [],
      unknown: [],
      merchandise: [],
    };

  const bought: string[] = [];
  if (items.some((i) => !isGuided(i))) {
    const tier = state.tiers.find((t) => t.id === "online" && !t.archived);
    if (!tier) throw new Error("Tier Coaching online non disponibile.");
    bought.push(tier.id);
  }
  if (items.some(isGuided)) {
    // By its explicit service, never by name; the one for guided programs only.
    const tiers = state.tiers.filter(
      (t) => !t.archived && t.entitlements?.guided,
    );
    const tier =
      tiers.find((t) => !t.entitlements!.plans && !t.entitlements!.lessons) ??
      tiers[0];
    if (!tier) throw new Error("Tier Programma guidato non disponibile.");
    bought.push(tier.id);
  }
  if (goods.length) {
    const tier = state.tiers.find(
      (t) => t.id === merchandiseTierId && !t.archived,
    );
    if (!tier) throw new Error("Tier Merchandising non disponibile.");
    bought.push(tier.id);
  }
  const tierIds = [
    ...new Set([...(old ? studentTierIds(old) : []), ...bought]),
  ];
  const student: CrmStudent = old
    ? { ...old, tierIds, tierId: tierIds[0]! }
    : {
        id: crypto.randomUUID(),
        firstName: order.firstName || order.email.split("@")[0]!,
        lastName: order.lastName,
        email: order.email,
        coach: options.coachName,
        status: "active",
        tierId: tierIds[0]!,
        tierIds,
        joinedAt: paidOn,
        properties: {},
      };
  if (!student.phone && order.phone) student.phone = order.phone;
  const billing = latestBilling(student.billingDetails, order.billing);
  if (billing) student.billingDetails = billing;

  const existing = student.onlineSubscriptions ?? [];
  const added: OnlineSubscription[] = [];
  const enrollments = [...(student.guidedPrograms ?? [])];
  const guided: GuidedEnrollment[] = [];
  const unknown: string[] = [];
  const purchase: ShopPurchase = { orderId: order.id, paidOn, items: [] };
  for (const item of items) {
    const name = item.name || item.sku || item.productId;
    const category = guidedProgram(item);
    purchase.items.push({
      name,
      amount: item.total,
      ...(category ? { guided: category } : {}),
    });
    if (category) {
      let enrollment = enrollments.find((g) => g.category === category);
      if (!enrollment) {
        enrollment = { category, startsOn: paidOn, level: "base" };
        enrollments.push(enrollment);
      }
      if (!guided.includes(enrollment)) guided.push(enrollment);
      continue;
    }
    const months = coachingMonths(item);
    if (!months) {
      unknown.push(name);
      continue;
    }
    const last = [...existing, ...added]
      .map((s) => s.endsOn)
      .toSorted()
      .at(-1);
    const startsOn = nextMonday(
      last && last >= paidOn ? shiftDay(last, 1) : paidOn,
    );
    added.push({
      id: crypto.randomUUID(),
      createdAt: options.now.toISOString(),
      durationMonths: months,
      startsOn,
      endsOn: defaultEndDate(startsOn, months),
      coachId: options.coachId,
      price: item.total || coachingPrices[months],
      orderId: order.id,
      ...(item.total
        ? {
            payments: [
              {
                amount: item.total,
                date: shopPaymentDate(paidOn),
                by: shopName,
              },
            ],
          }
        : {}),
    });
  }
  const merchandise = goods.map((item) => {
    const name = item.name || item.sku || item.productId;
    const label = item.quantity > 1 ? `${name} × ${item.quantity}` : name;
    purchase.items.push({
      name: label.slice(0, 200),
      amount: item.total,
      merchandise: true,
    });
    return label;
  });
  if (goods.length && order.shipping)
    purchase.items.push({
      name: "Spedizione",
      amount: order.shipping,
      merchandise: true,
    });
  const next: CrmStudent = {
    ...student,
    ...(added.length
      ? {
          onlineSubscriptions: [...existing, ...added].toSorted((a, b) =>
            a.startsOn.localeCompare(b.startsOn),
          ),
        }
      : {}),
    ...(guided.length ? { guidedPrograms: enrollments } : {}),
    shopPurchases: [...(student.shopPurchases ?? []), purchase],
  };
  return {
    state: {
      ...state,
      students: old
        ? state.students.map((s) => (s.id === next.id ? next : s))
        : [next, ...state.students],
    },
    studentId: next.id,
    created: !old,
    already: false,
    subscriptions: added,
    guided,
    unknown,
    merchandise,
  };
}
