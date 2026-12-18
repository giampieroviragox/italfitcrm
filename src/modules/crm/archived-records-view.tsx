"use client";
import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatDate } from "@/lib/format";
import {
  archivedOf,
  type ArchivedKind,
  type ArchivedRecord,
} from "./archived-records";
import { lessonVenues } from "./lesson-wallet";
import type { CrmStudent } from "./model";
import { euro } from "./money";
import { fitnessTest, testValueLabel } from "./progress-records";
import { restoreStudentRecord, useCan } from "./store";
import { FormError } from "./ui";

const romeDay = (iso: string) =>
  new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Rome" }).format(
    new Date(iso),
  );

/** What an archived record was, in one line. */
function describe(entry: ArchivedRecord, money: boolean): string {
  switch (entry.kind) {
    case "subscription": {
      const s = entry.record;
      return `Coaching online ${s.durationMonths} mesi · ${formatDate(s.startsOn)} → ${formatDate(s.endsOn)}${money ? ` · ${euro(s.price)}` : ""}`;
    }
    case "lesson": {
      const l = entry.record;
      return `Lezione del ${formatDate(romeDay(l.startsAt))} · ${lessonVenues[l.venue]} · ${l.creditId ? "dal pacchetto" : euro(l.price)}`;
    }
    case "max": {
      const m = entry.record;
      return `Massimale ${m.exercise} · ${m.reps}RM ${String(m.kg).replace(".", ",")} kg · ${formatDate(m.date)}`;
    }
    case "measurement":
      return `Misure del ${formatDate(entry.record.date)}`;
    case "test": {
      const test = fitnessTest(entry.record.test);
      return `Test ${test?.label ?? entry.record.test} · ${test ? testValueLabel(test, entry.record.value) : entry.record.value} · ${formatDate(entry.record.date)}`;
    }
    case "race":
      return `Gara ${entry.record.name} · ${formatDate(entry.record.date)}`;
  }
}

/** Archived parts of a student's record, closed until needed, to restore. */
export function ArchivedRecords({
  student,
  kinds,
  editable,
}: {
  student: CrmStudent;
  kinds: ArchivedKind[];
  editable: boolean;
}) {
  const can = useCan();
  const money = can("coaching") || can("accounting.online");
  const [pending, setPending] = useState("");
  const [error, setError] = useState("");
  const entries = archivedOf(student, ...kinds);
  if (!entries.length) return null;
  return (
    <details className="group rounded-2xl border bg-card">
      <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 px-4 py-2.5 text-sm font-medium [&::-webkit-details-marker]:hidden">
        Archiviati ({entries.length})
        <ChevronDown
          className="size-4 transition-transform group-open:rotate-180"
          aria-hidden
        />
      </summary>
      <div className="space-y-2 border-t px-4 py-2">
        <FormError message={error} />
        <ul className="divide-y">
          {entries.map((entry) => (
            <li
              key={entry.id}
              className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-2.5 text-sm"
            >
              <div className="min-w-0">
                <p className="font-medium">{describe(entry, money)}</p>
                <p className="text-muted-foreground">
                  Archiviato il {formatDate(romeDay(entry.archivedAt))}
                  {entry.by ? ` da ${entry.by}` : ""}
                </p>
              </div>
              {editable && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={Boolean(pending)}
                  onClick={async () => {
                    setPending(entry.id);
                    setError("");
                    try {
                      await restoreStudentRecord(student.id, entry.id);
                    } catch (e) {
                      setError((e as Error).message);
                    } finally {
                      setPending("");
                    }
                  }}
                >
                  {pending === entry.id ? "Ripristino…" : "Ripristina"}
                </Button>
              )}
            </li>
          ))}
        </ul>
      </div>
    </details>
  );
}
