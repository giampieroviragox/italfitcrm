"use client";

import { useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { staffBooking } from "./lesson-booking";
import { leaveWaitlist, waitingFor } from "./lesson-waitlist";
import { updateCrm, useCrm } from "./store";
import { FormError } from "./ui";

/** Who waits for a place, in order. The first one enters when one is free. */
export function WaitlistView({
  lessonId,
  full,
  closed,
}: {
  lessonId: string;
  full: boolean;
  /** Over, cancelled or already counted. */
  closed: boolean;
}) {
  const state = useCrm();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const waiting = waitingFor(state, lessonId);
  if (!waiting.length || closed) return null;
  const run = async (update: Parameters<typeof updateCrm>[0]) => {
    setBusy(true);
    setError("");
    try {
      await updateCrm(update);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="mt-5 space-y-2" aria-label="Lista d’attesa">
      <div>
        <h3 className="text-sm font-semibold">
          Lista d’attesa · {waiting.length}
        </h3>
        <p className="text-sm text-muted-foreground">
          Se si libera un posto, il primo entra da solo e riceve l’email. Nelle
          ultime 12 ore decidi tu.
        </p>
      </div>
      <FormError message={error} />
      <ol className="divide-y rounded-xl border px-4">
        {waiting.map((b, i) => {
          const s = state.students.find((x) => x.id === b.studentId);
          const name = s ? `${s.firstName} ${s.lastName}` : "Studente";
          return (
            <li
              key={b.id}
              className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 py-2.5"
            >
              <Link
                href={`/admin/studenti/${encodeURIComponent(b.studentId)}`}
                className="text-sm hover:underline"
              >
                {i + 1}. {name}
              </Link>
              <span className="flex gap-1">
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  disabled={busy || full}
                  title={full ? "La lezione è al completo" : undefined}
                  onClick={() =>
                    void run((st) =>
                      staffBooking(st, lessonId, b.studentId, false),
                    )
                  }
                >
                  Iscrivi
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  disabled={busy}
                  aria-label={`Togli ${name} dalla lista d’attesa`}
                  onClick={() => void run((st) => leaveWaitlist(st, b.id))}
                >
                  Togli
                </Button>
              </span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
