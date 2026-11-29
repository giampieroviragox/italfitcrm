import type { CrmTier } from "./model.ts";

export function studentTierIds(student: {
  tierId: string;
  tierIds?: string[];
}): string[] {
  return student.tierIds ?? [student.tierId];
}

/**
 * A student's tiers in the order of the tier list, so they read the same in
 * every student (list, profile, groups, CSV) whatever order they were picked.
 * The saved `tierIds` (and `tierId`, the first one) do not change.
 */
export function orderedTierIds(
  student: { tierId: string; tierIds?: string[] },
  tiers: readonly Pick<CrmTier, "id">[],
): string[] {
  const rank = (id: string) => {
    const index = tiers.findIndex((t) => t.id === id);
    return index === -1 ? tiers.length : index;
  };
  return studentTierIds(student).toSorted((a, b) => rank(a) - rank(b));
}

export function studentTierLabel(
  student: { tierId: string; tierIds?: string[] },
  tiers: readonly Pick<CrmTier, "id" | "name">[],
): string {
  return orderedTierIds(student, tiers)
    .map((id) => tiers.find((t) => t.id === id)?.name ?? "Tier non disponibile")
    .join(" + ");
}
