import { lessonWallet } from "./lesson-wallet.ts";
import { archivedRecords } from "./archive-restore.ts";
import {
  onlineReceipts,
  onlineSubscriptions,
  programFees,
} from "./online-coaching.ts";
import { isBookingPriority, lessonOpenings } from "./lesson-openings.ts";
import { priceHistory, priceList } from "./price-list.ts";
import { shopPurchases } from "./shop-orders.ts";
import { guidedSubscriptions } from "./guided-subscriptions.ts";
import { billingDetails } from "./billing-details.ts";
import { maxRecords } from "./workout-log.ts";
import { bodyMeasurements, testResults } from "./progress-records.ts";
import { cycleFeedbacks, races } from "./cycle-feedback.ts";
import { intake } from "./intake.ts";
import { isPermission, isTeamRole } from "./permissions.ts";
import {
  propertyTypes,
  validDate,
  type CrmState,
  type PropertyValue,
} from "./model.ts";
import {
  guidedCategories,
  isGuidedCategory,
  isGuidedLevel,
} from "./plan-cycles.ts";
import { validCoachImage } from "./student-coach.ts";
import { isWorkoutEntries } from "./workout-entry-schema.ts";
import { isFitnessData } from "./fitness-logic.ts";
import { isTierAccess } from "./tier-access.ts";
import { isAvailability } from "./availability.ts";
import { isStudentPhoto } from "./student-photo.ts";
const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);
const strings = (v: unknown): v is string[] =>
  Array.isArray(v) && v.every((x) => typeof x === "string");
const value = (v: unknown): v is PropertyValue =>
  typeof v === "string" ||
  typeof v === "boolean" ||
  (typeof v === "number" && Number.isFinite(v)) ||
  strings(v);
function validDirectory(c: unknown): boolean {
  if (!isObject(c)) return false;
  return (
    typeof c.query === "string" &&
    ["all", "active", "invited", "paused"].includes(String(c.status)) &&
    typeof c.tier === "string" &&
    typeof c.archived === "boolean" &&
    strings(c.columns) &&
    (c.groupBy === undefined || typeof c.groupBy === "string") &&
    (c.columnWidths === undefined ||
      (isObject(c.columnWidths) &&
        Object.values(c.columnWidths).every(
          (width) =>
            typeof width === "number" &&
            Number.isFinite(width) &&
            width >= 140 &&
            width <= 560,
        ))) &&
    ["table", "grid"].includes(String(c.layout)) &&
    typeof c.sortKey === "string" &&
    ["asc", "desc"].includes(String(c.sortDirection)) &&
    typeof c.pageSize === "number" &&
    [10, 25, 50].includes(c.pageSize) &&
    Array.isArray(c.filters) &&
    c.filters.every(
      (f) =>
        isObject(f) &&
        typeof f.id === "string" &&
        typeof f.propertyId === "string" &&
        typeof f.value === "string" &&
        [
          "contains",
          "equals",
          "not_equals",
          "gt",
          "lt",
          "before",
          "after",
          "has_any",
          "has_all",
          "is_empty",
          "is_not_empty",
        ].includes(String(f.operator)) &&
        (f.values === undefined || strings(f.values)),
    )
  );
}
export function isCrmState(v: unknown): v is CrmState {
  if (
    !isObject(v) ||
    v.version !== 1 ||
    !Array.isArray(v.students) ||
    !Array.isArray(v.tiers) ||
    !Array.isArray(v.properties) ||
    !Array.isArray(v.admins)
  )
    return false;
  const unique = (items: unknown[]) =>
    items.every(
      (x) => isObject(x) && typeof x.id === "string" && x.id.trim().length > 0,
    ) &&
    new Set(items.map((x) => (x as Record<string, unknown>).id)).size ===
      items.length;
  return (
    isFitnessData(v) &&
    (v.directory === undefined || validDirectory(v.directory)) &&
    (v.activeViewId === undefined || typeof v.activeViewId === "string") &&
    (v.views === undefined ||
      (Array.isArray(v.views) &&
        unique(v.views) &&
        v.views.every(
          (view) =>
            isObject(view) &&
            typeof view.id === "string" &&
            typeof view.name === "string" &&
            validDirectory(view.config),
        ))) &&
    [v.students, v.tiers, v.properties, v.admins].every(unique) &&
    v.tiers.every(
      (t) =>
        isObject(t) &&
        ["id", "name", "description"].every((k) => typeof t[k] === "string") &&
        typeof t.archived === "boolean" &&
        (t.entitlements === undefined || isTierAccess(t.entitlements)) &&
        (t.priceList === undefined ||
          priceList.safeParse(t.priceList).success) &&
        (t.lessonOpenings === undefined ||
          lessonOpenings.safeParse(t.lessonOpenings).success) &&
        (t.priceHistory === undefined ||
          priceHistory.safeParse(t.priceHistory).success),
    ) &&
    v.properties.every(
      (p) =>
        isObject(p) &&
        ["id", "name", "description", "group"].every(
          (k) => typeof p[k] === "string",
        ) &&
        typeof p.type === "string" &&
        Object.hasOwn(propertyTypes, p.type) &&
        typeof p.required === "boolean" &&
        typeof p.archived === "boolean" &&
        (p.deleted === undefined || typeof p.deleted === "boolean") &&
        strings(p.options),
    ) &&
    v.students.every(
      (s) =>
        isObject(s) &&
        [
          "id",
          "firstName",
          "lastName",
          "email",
          "tierId",
          "joinedAt",
          "coach",
        ].every((k) => typeof s[k] === "string") &&
        (s.tierIds === undefined ||
          (strings(s.tierIds) &&
            s.tierIds.length > 0 &&
            s.tierIds[0] === s.tierId &&
            new Set(s.tierIds).size === s.tierIds.length &&
            s.tierIds.every((id) =>
              (v.tiers as Record<string, unknown>[]).some((t) => t.id === id),
            ))) &&
        ["active", "invited", "paused"].includes(String(s.status)) &&
        (s.bookingPriority === undefined ||
          isBookingPriority(s.bookingPriority)) &&
        (s.photo === undefined || isStudentPhoto(s.photo, s.id)) &&
        (s.lessonWallet === undefined ||
          lessonWallet.safeParse(s.lessonWallet).success) &&
        (s.archivedRecords === undefined ||
          archivedRecords.safeParse(s.archivedRecords).success) &&
        (s.maxes === undefined || maxRecords.safeParse(s.maxes).success) &&
        (s.measurements === undefined ||
          bodyMeasurements.safeParse(s.measurements).success) &&
        (s.testResults === undefined ||
          testResults.safeParse(s.testResults).success) &&
        (s.cycleFeedback === undefined ||
          cycleFeedbacks.safeParse(s.cycleFeedback).success) &&
        (s.races === undefined || races.safeParse(s.races).success) &&
        (s.intake === undefined || intake.safeParse(s.intake).success) &&
        (s.guidedPrograms === undefined ||
          (Array.isArray(s.guidedPrograms) &&
            s.guidedPrograms.length <= guidedCategories.length &&
            new Set(
              s.guidedPrograms.map((g: unknown) =>
                isObject(g) ? g.category : g,
              ),
            ).size === s.guidedPrograms.length &&
            s.guidedPrograms.every(
              (g: unknown) =>
                isObject(g) &&
                isGuidedCategory(g.category) &&
                (g.level === undefined || isGuidedLevel(g.level)) &&
                typeof g.startsOn === "string" &&
                validDate(g.startsOn),
            ))) &&
        (s.onlineReceipts === undefined ||
          onlineReceipts.safeParse(s.onlineReceipts).success) &&
        (s.shopPurchases === undefined ||
          shopPurchases.safeParse(s.shopPurchases).success) &&
        (s.guidedSubscriptions === undefined ||
          guidedSubscriptions.safeParse(s.guidedSubscriptions).success) &&
        (s.billingDetails === undefined ||
          billingDetails.safeParse(s.billingDetails).success) &&
        (s.onlineSubscriptions === undefined ||
          onlineSubscriptions.safeParse(s.onlineSubscriptions).success) &&
        (s.workoutEntries === undefined ||
          isWorkoutEntries(s.workoutEntries)) &&
        (s.phone === undefined || typeof s.phone === "string") &&
        (s.archived === undefined || typeof s.archived === "boolean") &&
        (s.accessDisabled === undefined ||
          typeof s.accessDisabled === "boolean") &&
        (s.access === undefined ||
          s.access === null ||
          (isObject(s.access) &&
            ["active", "invited"].includes(String(s.access.status)) &&
            typeof s.access.invitedAt === "string" &&
            (s.access.enabled === undefined ||
              typeof s.access.enabled === "boolean"))) &&
        (s.revision === undefined ||
          (Number.isSafeInteger(s.revision) && Number(s.revision) >= 0)) &&
        ["notes", "history"].every(
          (k) =>
            s[k] === undefined ||
            (Array.isArray(s[k]) &&
              s[k].every(
                (n: unknown) =>
                  isObject(n) &&
                  typeof n.id === "string" &&
                  typeof n.text === "string" &&
                  (n.actorId === undefined || typeof n.actorId === "string") &&
                  (n.actorName === undefined ||
                    typeof n.actorName === "string") &&
                  (n.details === undefined || strings(n.details)) &&
                  typeof n.createdAt === "string" &&
                  Number.isFinite(Date.parse(n.createdAt)),
              )),
        ) &&
        isObject(s.properties) &&
        Object.values(s.properties).every(value) &&
        (v.tiers as Record<string, unknown>[]).some((t) => t.id === s.tierId),
    ) &&
    v.admins.every(
      (a) =>
        isObject(a) &&
        ["id", "name", "email"].every((k) => typeof a[k] === "string") &&
        ["owner", "admin"].includes(String(a.role)) &&
        (a.teamRole === undefined || isTeamRole(a.teamRole)) &&
        (a.permissions === undefined ||
          (Array.isArray(a.permissions) &&
            a.permissions.every(isPermission) &&
            new Set(a.permissions).size === a.permissions.length)) &&
        (a.compensationFees === undefined ||
          programFees.safeParse(a.compensationFees).success) &&
        ["draft", "active"].includes(String(a.status)) &&
        (a.avatarUrl === undefined || validCoachImage(a.avatarUrl)) &&
        (a.availability === undefined || isAvailability(a.availability)),
    ) &&
    v.admins.some((a) => isObject(a) && a.role === "owner")
  );
}
