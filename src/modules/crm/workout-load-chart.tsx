"use client";

import { useId, useMemo, useState } from "react";
import Link from "next/link";
import { ChartNoAxesCombined } from "lucide-react";
import { SelectControl } from "@/components/ui/select-control";
import type { TierAccess } from "./model";
import { formatKg, workoutLoadSeries, type LoggedSession } from "./workout-log";
import { TrendPlot } from "./trend-chart";

type LoadSeries = ReturnType<typeof workoutLoadSeries>[number];

export function WorkoutLoadChart({
  history,
  services,
}: {
  history: LoggedSession[];
  services: TierAccess;
}) {
  const id = useId();
  const tracks = useMemo(() => workoutLoadSeries(history), [history]);
  const [selected, setSelected] = useState("");
  const track = tracks.find((item) => item.id === selected) ?? tracks[0];

  return (
    <section aria-labelledby={`${id}-title`} className="min-w-0 space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id={`${id}-title`} className="text-xl font-bold tracking-tight">
            Andamento dei carichi
          </h2>
          <p className="text-sm text-muted-foreground">
            Il carico più alto registrato in ogni allenamento.
          </p>
        </div>
        {track && (
          <div className="w-full min-w-0 sm:w-56">
            <label
              htmlFor={`${id}-exercise`}
              className="mb-1.5 block text-sm font-medium"
            >
              Esercizio
            </label>
            <SelectControl
              id={`${id}-exercise`}
              value={track.id}
              onChange={(event) => setSelected(event.target.value)}
              className="h-11 text-base sm:text-sm"
              contentClassName="student-area"
            >
              {tracks.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.exercise}
                </option>
              ))}
            </SelectControl>
          </div>
        )}
      </div>
      {track ? (
        <LoadPlot track={track} />
      ) : (
        <div className="rounded-xl border border-dashed bg-background px-4 py-6 text-center">
          <ChartNoAxesCombined
            className="mx-auto mb-2 size-6 text-muted-foreground"
            aria-hidden
          />
          <p className="text-sm font-semibold">Nessun carico registrato</p>
          <p className="mx-auto mt-1 max-w-sm text-sm text-muted-foreground">
            Salva almeno una serie con il carico in kg dal tuo piano per vederla
            qui.
          </p>
          <div className="mt-2 flex flex-wrap justify-center gap-x-4">
            {(services.coaching ?? services.plans) && (
              <Link
                href="/area-studente/piano"
                className="inline-flex min-h-10 items-center text-sm font-medium text-primary hover:underline"
              >
                Apri Coaching online
              </Link>
            )}
            {(services.guided ?? services.plans) && (
              <Link
                href="/area-studente/programma-guidato"
                className="inline-flex min-h-10 items-center text-sm font-medium text-primary hover:underline"
              >
                Apri Programma guidato
              </Link>
            )}
          </div>
        </div>
      )}
    </section>
  );
}

function LoadPlot({ track }: { track: LoadSeries }) {
  return (
    <TrendPlot
      points={track.points.map(({ id, date, kg }) => ({ id, date, value: kg }))}
      format={formatKg}
      label={`Grafico dei carichi di ${track.exercise}`}
      latestLabel="Ultimo carico"
      columnLabel="Carico"
      single="Registra un altro allenamento per confrontare i carichi."
    />
  );
}
