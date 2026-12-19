import type { AvailabilitySlot } from "./availability.ts";
import type { Student } from "@/types/domain";
export const propertyTypes = {
  text: "Testo su una riga",
  textarea: "Testo multiriga",
  number: "Numero",
  date: "Data",
  select: "Dropdown",
  radio: "Scelta singola",
  multiselect: "Scelta multipla",
  boolean: "Sì / No",
  url: "Link",
  email: "Email",
  phone: "Telefono",
} as const;
export type PropertyType = keyof typeof propertyTypes;
export type PropertyValue = string | number | boolean | string[];
export interface CrmProperty {
  deleted?: boolean;
  id: string;
  name: string;
  type: PropertyType;
  description: string;
  group: string;
  required: boolean;
  options: string[];
  archived: boolean;
}
export interface CrmTier {
  id: string;
  name: string;
  description: string;
  archived: boolean;
  entitlements?: TierAccess;
  /** The team's prices, kept on one tier only: read them with `priceListOf`. */
  priceList?: import("./price-list.ts").PriceList;
  /** Earlier lists, each valid until the moment it was replaced. */
  priceHistory?: import("./price-list.ts").PastPriceList[];
  /** Weekly opening of the group lessons: read it with `lessonOpeningsOf`. */
  lessonOpenings?: import("./lesson-openings.ts").LessonOpenings;
}
export interface TierAccess {
  /**
   * Stored in a tier: Coaching online plans. As a student's services: any
   * training plan (coaching online or guided program), e.g. to log workouts.
   */
  plans: boolean;
  lessons: boolean;
  monthlyBookingLimit: number | null;
  /** Guided programs (Hyrox, Old School, Hybrid, Home Edition). */
  guided?: boolean;
  /** Student services only: Coaching online plans. */
  coaching?: boolean;
}
export interface AccountAccess {
  enabled?: boolean;
  status: "invited" | "active";
  invitedAt: string;
}
export interface CrmStudent extends Omit<Student, "tierId"> {
  /** Turn in the weekly opening of the group lessons; none is the last. */
  bookingPriority?: import("./lesson-openings.ts").BookingPriority;
  lessonWallet?: import("./lesson-wallet.ts").LessonWallet;
  onlineSubscriptions?: import("./online-coaching.ts").OnlineSubscription[];
  /** Receipts uploaded by the student for online coaching payments. */
  onlineReceipts?: import("./lesson-wallet.ts").Receipt[];
  /** Orders from the website: what was bought and paid. */
  shopPurchases?: import("./shop-orders.ts").ShopPurchase[];
  /** Guided programs paid through Stripe: copied from there, never edited. */
  guidedSubscriptions?: import("./guided-subscriptions.ts").GuidedSubscription[];
  /** Invoice data from the website checkout; only for who keeps the accounts. */
  billingDetails?: import("./billing-details.ts").BillingDetails;
  /** Taken away from the record but never deleted: can be restored. */
  archivedRecords?: import("./archived-records.ts").ArchivedRecord[];
  maxes?: import("./workout-log.ts").MaxRecord[];
  /** Weight and circumferences over time, recorded by the student or the team. */
  measurements?: import("./progress-records.ts").BodyMeasurement[];
  /** Results of the predefined fitness tests. */
  testResults?: import("./progress-records.ts").TestResult[];
  cycleFeedback?: import("./cycle-feedback.ts").CycleFeedback[];
  races?: import("./cycle-feedback.ts").Race[];
  /** Initial questionnaire, filled in by the student. */
  intake?: import("./intake.ts").Intake;
  /** Guided programs the student follows, each from its enrollment day. */
  guidedPrograms?: import("./plan-cycles.ts").GuidedEnrollment[];
  workoutEntries?: import("./fitness-model").WorkoutEntry[];
  access?: AccountAccess | null;
  tierId: string;
  properties: Record<string, PropertyValue>;
  archived?: boolean;
  accessDisabled?: boolean;
  notes?: CrmNote[];
  history?: CrmActivity[];
  revision?: number;
}
export interface AdminMember {
  avatarUrl?: string;
  access?: AccountAccess | null;
  id: string;
  name: string;
  email: string;
  role: "owner" | "admin";
  status: "draft" | "active";
  availability?: AvailabilitySlot[];
  /** Role preset for non-owner members (default "admin"). */
  teamRole?: import("./permissions.ts").TeamRole;
  /** Custom permissions; when absent the role preset applies. */
  permissions?: import("./permissions.ts").Permission[];
  /** Paid for each program they follow, by package length (cents). */
  compensationFees?: import("./online-coaching.ts").ProgramFees;
}
export interface CrmState {
  version: 1;
  plans?: import("./fitness-model").WorkoutPlan[];
  assignments?: import("./fitness-model").PlanAssignment[];
  lessons?: import("./fitness-model").Lesson[];
  bookings?: import("./fitness-model").LessonBooking[];
  views?: CrmView[];
  directory?: DirectoryConfig;
  activeViewId?: string;
  students: CrmStudent[];
  tiers: CrmTier[];
  properties: CrmProperty[];
  admins: AdminMember[];
}
export function displayValue(value: PropertyValue | undefined) {
  return value === undefined ||
    (typeof value === "string" && value.trim() === "") ||
    (Array.isArray(value) && !value.length)
    ? "—"
    : Array.isArray(value)
      ? value.join(", ")
      : typeof value === "boolean"
        ? value
          ? "Sì"
          : "No"
        : String(value);
}
export const choiceTypes: PropertyType[] = ["select", "radio", "multiselect"];
export function validPropertyValue(
  p: CrmProperty,
  value: PropertyValue | undefined,
): boolean {
  const empty =
    value === undefined ||
    (typeof value === "string" && value.trim() === "") ||
    (Array.isArray(value) && value.length === 0);
  if (empty) return !p.required;
  if (p.type === "boolean") return typeof value === "boolean";
  if (p.type === "number")
    return typeof value === "number" && Number.isFinite(value);
  if (p.type === "multiselect")
    return (
      Array.isArray(value) &&
      new Set(value).size === value.length &&
      value.every((v) => p.options.includes(v))
    );
  if (typeof value !== "string") return false;
  if (p.type === "select" || p.type === "radio")
    return p.options.includes(value);
  if (p.type === "email") return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
  if (p.type === "url") {
    try {
      return ["http:", "https:"].includes(new URL(value).protocol);
    } catch {
      return false;
    }
  }
  if (p.type === "date")
    return /^\d{4}-\d{2}-\d{2}$/.test(value) && validDate(value);
  return true;
}

export interface CrmNote {
  actorId?: string;
  actorName?: string;
  id: string;
  text: string;
  createdAt: string;
}
export interface CrmActivity {
  details?: string[];
  actorId?: string;
  actorName?: string;
  id: string;
  text: string;
  createdAt: string;
}
export type FilterOperator =
  | "contains"
  | "equals"
  | "not_equals"
  | "gt"
  | "lt"
  | "before"
  | "after"
  | "has_any"
  | "has_all"
  | "is_empty"
  | "is_not_empty";
export interface PropertyFilter {
  id: string;
  propertyId: string;
  operator: FilterOperator;
  value: string;
  values?: string[];
}
export interface DirectoryConfig {
  query: string;
  status: "all" | CrmStudent["status"];
  tier: string;
  archived: boolean;
  columns: string[];
  columnWidths?: Record<string, number>;
  groupBy?: string;
  layout: "table" | "grid";
  sortKey: string;
  sortDirection: "asc" | "desc";
  filters: PropertyFilter[];
  pageSize: 10 | 25 | 50;
}
export interface CrmView {
  id: string;
  name: string;
  config: DirectoryConfig;
}
export const defaultDirectory: DirectoryConfig = {
  query: "",
  status: "all",
  tier: "all",
  archived: false,
  columns: ["email", "tier", "access", "joinedAt"],
  layout: "table",
  sortKey: "joinedAt",
  sortDirection: "desc",
  filters: [],
  pageSize: 25,
};

export function validDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + "T12:00:00Z");
  return (
    Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value
  );
}
export function emptyValue(value: PropertyValue | undefined) {
  return (
    value === undefined ||
    (typeof value === "string" && !value.trim()) ||
    (Array.isArray(value) && value.length === 0)
  );
}
export function normalize(value: string) {
  return value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .replace(/\s+/g, " ")
    .toLocaleLowerCase("it");
}
export function uniqueOptions(options: string[]) {
  const seen = new Set<string>();
  return options
    .map((o) => o.trim())
    .filter((o) => {
      if (!o || seen.has(normalize(o))) return false;
      seen.add(normalize(o));
      return true;
    });
}

export function formatPropertyValue(
  p: CrmProperty,
  value: PropertyValue | undefined,
): string {
  if (emptyValue(value)) return "—";
  if (p.type === "date" && typeof value === "string" && validDate(value))
    return new Intl.DateTimeFormat("it-IT", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      timeZone: "Europe/Rome",
    }).format(new Date(value + "T12:00:00Z"));
  if (p.type === "number" && typeof value === "number")
    return new Intl.NumberFormat("it-IT", {
      maximumFractionDigits: 12,
      useGrouping: "always",
    }).format(value);
  return displayValue(value);
}
