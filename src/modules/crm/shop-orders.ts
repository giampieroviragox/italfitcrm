import type { CrmState, CrmStudent } from "./model.ts";
import {
  coachingPrices,
  defaultEndDate,
  type CoachingDuration,
  type OnlineSubscription,
} from "./online-coaching.ts";
import { shiftDay } from "./plan-cycles.ts";

/**
 * Purchases on the website (WooCommerce). A paid order creates or updates the
 * client's record and records the online coaching package with its payment.
 * The automatic invite that follows is paused until SHOP_AUTO_INVITE=true
 * (decided by the user on 14/12/2026).
 */

export interface ShopOrder {
  id: string;
  status: string;
  /** Day the payment was received (Europe/Rome), when paid. */
  paidOn?: string;
  email: string;
  firstName: string;
  lastName: string;
  phone: string;
  items: { productId: string; name: string; sku: string; total: number }[];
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
    items: (Array.isArray(o.line_items) ? o.line_items : []).map((raw) => {
      const item = (raw ?? {}) as Record<string, unknown>;
      return {
        productId: String(item.product_id ?? ""),
        name: text(item.name),
        sku: text(item.sku, 80),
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
 * Online coaching packages recognized from the product name or SKU, e.g.
 * «Percorso personalizzato – 3 mesi», «Coaching online annuale». Anything else
 * is left to the staff.
 */
export function coachingMonths(item: {
  name: string;
  sku: string;
}): CoachingDuration | null {
  const label = `${item.name} ${item.sku}`.toLowerCase();
  if (!/personalizzat|coaching|percorso/.test(label)) return null;
  if (/\b12\s*mesi\b|annual/.test(label)) return 12;
  if (/\b6\s*mesi\b|semestral/.test(label)) return 6;
  if (/\b3\s*mesi\b|trimestral/.test(label)) return 3;
  return null;
}

/** First Monday on or after a day: new cycles start on Mondays. */
export function nextMonday(day: string) {
  const weekday = new Date(`${day}T12:00:00Z`).getUTCDay();
  return shiftDay(day, (8 - weekday) % 7);
}

export interface ShopOrderResult {
  state: CrmState;
  studentId: string;
  created: boolean;
  /** Packages recorded now (none when the order was already applied). */
  subscriptions: OnlineSubscription[];
  /** Products the CRM could not recognize: the staff completes the record. */
  unknown: string[];
}

/**
 * Applies a paid order: finds the client by email (or creates the record
 * with the Coaching online tier) and records each coaching package, paid on
 * the order day. The package starts on the next Monday, after the end of any
 * package already running. Applying the same order twice changes nothing.
 */
export function applyShopOrder(
  state: CrmState,
  order: ShopOrder,
  options: { coachId: string; coachName: string; now: Date },
): ShopOrderResult {
  if (!isPaidOrder(order)) throw new Error("Ordine non pagato.");
  const tier = state.tiers.find((t) => t.id === "online" && !t.archived);
  if (!tier) throw new Error("Tier Coaching online non disponibile.");
  let student: CrmStudent | undefined = state.students.find(
    (s) => s.email.toLowerCase() === order.email,
  );
  const created = !student;
  if (!student) {
    student = {
      id: crypto.randomUUID(),
      firstName: order.firstName || order.email.split("@")[0]!,
      lastName: order.lastName,
      email: order.email,
      ...(order.phone ? { phone: order.phone } : {}),
      coach: options.coachName,
      status: "active",
      tierId: tier.id,
      tierIds: [tier.id],
      joinedAt: order.paidOn!,
      properties: {},
    };
  } else if (!(student.tierIds ?? [student.tierId]).includes(tier.id)) {
    const tierIds = [...(student.tierIds ?? [student.tierId]), tier.id];
    student = { ...student, tierIds, tierId: tierIds[0]! };
  }
  if (!student.phone && order.phone)
    student = { ...student, phone: order.phone };
  const existing = student.onlineSubscriptions ?? [];
  const already = existing.some((s) => s.orderId === order.id);
  const added: OnlineSubscription[] = [];
  const unknown: string[] = [];
  if (!already)
    for (const item of order.items) {
      const months = coachingMonths(item);
      if (!months) {
        unknown.push(item.name || item.sku || item.productId);
        continue;
      }
      const last = [...existing, ...added]
        .map((s) => s.endsOn)
        .toSorted()
        .at(-1);
      const from =
        last && last >= order.paidOn! ? shiftDay(last, 1) : order.paidOn!;
      const startsOn = nextMonday(from);
      const price = item.total || coachingPrices[months];
      added.push({
        id: crypto.randomUUID(),
        createdAt: options.now.toISOString(),
        durationMonths: months,
        startsOn,
        endsOn: defaultEndDate(startsOn, months),
        coachId: options.coachId,
        price,
        orderId: order.id,
        ...(item.total
          ? {
              payments: [
                {
                  amount: item.total,
                  date: `${order.paidOn}T11:00:00.000Z`,
                  by: "Sito Team Italfit",
                },
              ],
            }
          : {}),
      });
    }
  const next: CrmStudent = {
    ...student,
    onlineSubscriptions: [...existing, ...added].toSorted((a, b) =>
      a.startsOn.localeCompare(b.startsOn),
    ),
  };
  return {
    state: {
      ...state,
      students: created
        ? [next, ...state.students]
        : state.students.map((s) => (s.id === next.id ? next : s)),
    },
    studentId: next.id,
    created,
    subscriptions: added,
    unknown,
  };
}
