import { z } from "zod";
import type { CrmStudent } from "./model.ts";

/**
 * Who the invoice goes to: the data typed at the checkout of the website. The
 * invoices are made outside the CRM by the accountant, who reads them here.
 */
export const billingDetails = z.object({
  /** May differ from the student, e.g. when a parent pays. */
  name: z.string().max(200),
  taxCode: z.string().max(32).optional(),
  address: z.string().max(400),
  postcode: z.string().max(20),
  city: z.string().max(120),
  /** Province code, as WooCommerce stores it (MB, MI…). */
  province: z.string().max(80),
  /** Two-letter country code. */
  country: z.string().max(2),
});
export type BillingDetails = z.infer<typeof billingDetails>;

const text = (v: unknown, max: number) =>
  typeof v === "string" ? v.trim().replace(/\s+/g, " ").slice(0, max) : "";

/**
 * The checkout field is `billing_codice_fiscale`; WooCommerce keeps it in the
 * order's meta data as `_billing_codice_fiscale`.
 */
const taxCodeKeys = new Set(["billing_codice_fiscale", "codice_fiscale"]);
function orderTaxCode(order: Record<string, unknown>) {
  const billing = (order.billing ?? {}) as Record<string, unknown>;
  const meta = Array.isArray(order.meta_data) ? order.meta_data : [];
  const values = [
    billing.codice_fiscale,
    ...meta.flatMap((raw) => {
      const item = (raw ?? {}) as Record<string, unknown>;
      return taxCodeKeys.has(text(item.key, 80).replace(/^_/, ""))
        ? [item.value]
        : [];
    }),
  ];
  return (
    values
      .map((v) => text(v, 80).replace(/\s/g, "").toUpperCase().slice(0, 32))
      .find(Boolean) ?? ""
  );
}

/** Billing data of a WooCommerce order (REST API v3 / webhook payload). */
export function orderBilling(
  order: Record<string, unknown>,
): BillingDetails | undefined {
  const b = (order.billing ?? {}) as Record<string, unknown>;
  const taxCode = orderTaxCode(order);
  const address = [text(b.address_1, 200), text(b.address_2, 190)]
    .filter(Boolean)
    .join(", ");
  if (!taxCode && !address) return undefined;
  return {
    name:
      text(b.company, 200) ||
      `${text(b.first_name, 80)} ${text(b.last_name, 80)}`.trim(),
    ...(taxCode ? { taxCode } : {}),
    address,
    postcode: text(b.postcode, 20),
    city: text(b.city, 120),
    province: text(b.state, 80),
    country: text(b.country, 2).toUpperCase(),
  };
}

/**
 * The data to keep after an order: the latest wins, but one without a tax code
 * never replaces data that has it.
 */
export const latestBilling = (
  old: BillingDetails | undefined,
  next: BillingDetails | undefined,
) => (!next || (old?.taxCode && !next.taxCode) ? old : next);

/** «Via Esempio, 1 · 20900 Monza (MB)», with the country only when abroad. */
export function billingAddress(b: BillingDetails) {
  const place = [b.postcode, b.city, b.province && `(${b.province})`]
    .filter(Boolean)
    .join(" ");
  return [b.address, place, b.country !== "IT" && b.country]
    .filter(Boolean)
    .join(" · ");
}

/** Cells for the accountant's CSV, in the order of `billingColumns`. */
export const billingColumns = [
  "Intestatario",
  "Codice fiscale",
  "Indirizzo",
  "CAP",
  "Città",
  "Provincia",
  "Paese",
];
export const billingCells = (
  student: Pick<CrmStudent, "billingDetails"> | undefined,
) => {
  const b = student?.billingDetails;
  return [
    b?.name ?? "",
    b?.taxCode ?? "",
    b?.address ?? "",
    b?.postcode ?? "",
    b?.city ?? "",
    b?.province ?? "",
    b?.country ?? "",
  ];
};
