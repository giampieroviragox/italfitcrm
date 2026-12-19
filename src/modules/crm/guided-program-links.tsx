"use client";

import Link from "next/link";
import { todayRome } from "./fitness-logic";
import { guidedRow, guidedRowText, guidedStatusLabels } from "./guided-todo";
import type { CrmStudent } from "./model";
import {
  guidedCategories,
  guidedLabel,
  type GuidedCategory,
} from "./plan-cycles";
import { StatusPill, type PillTone } from "./status-pill";
import { useCrm } from "./store";
import type { GuidedStatus } from "./guided-todo";

const statusTone: Record<GuidedStatus, PillTone> = {
  ready: "amber",
  waiting: "amber",
  unpaid: "amber",
  running: "green",
  upcoming: "sky",
  left: "muted",
};
export const GuidedStatusBadge = ({ status }: { status: GuidedStatus }) => (
  <StatusPill tone={statusTone[status]}>
    {guidedStatusLabels[status]}
  </StatusPill>
);

export const guidedStudentPath = (category: GuidedCategory, id: string) =>
  `/admin/programmi-guidati/${category}/${encodeURIComponent(id)}`;

/** The guided programs a student follows, each leading to its own page. */
export function GuidedProgramLinks({
  student,
  except,
  title = "Programmi guidati",
}: {
  student: CrmStudent;
  /** The program already on screen. */
  except?: GuidedCategory;
  title?: string;
}) {
  const state = useCrm();
  const today = todayRome();
  const rows = guidedCategories.flatMap(({ id }) => {
    const row = id !== except && guidedRow(state, student, id, today);
    return row ? [row] : [];
  });
  if (!rows.length) return null;
  return (
    <section className="rounded-2xl border bg-card">
      <h2 className="border-b px-4 py-3 text-sm font-semibold">{title}</h2>
      <ul className="divide-y">
        {rows.map((row) => (
          <li key={row.category}>
            <Link
              href={guidedStudentPath(row.category, student.id)}
              className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm transition-colors hover:bg-subtle"
            >
              <span className="min-w-0">
                <span className="block font-medium">
                  {guidedLabel(row.category)}
                </span>
                {row.status !== "left" && (
                  <span className="block text-xs text-muted-foreground">
                    {guidedRowText(row, today)}
                  </span>
                )}
              </span>
              <GuidedStatusBadge status={row.status} />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
