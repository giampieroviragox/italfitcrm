"use client";

import { CalendarDays, ChartNoAxesCombined, History } from "lucide-react";
import { Tabs } from "radix-ui";
import { cn } from "@/lib/utils";
import { RacesPanel } from "./cycle-feedback-view";
import type { RaceCommand } from "./cycle-feedback";
import type { StudentPortalData } from "./student-portal-model";
import { WorkoutLoadChart } from "./workout-load-chart";
import { MaxesPanel, WorkoutHistory } from "./workout-log-view";
import type { LoggedSession, MaxCommand } from "./workout-log";

const tabs = [
  { value: "carichi", label: "Carichi", Icon: ChartNoAxesCombined },
  { value: "storico", label: "Storico", Icon: History },
  { value: "gare", label: "Gare", Icon: CalendarDays },
];
const panel = "min-w-0 rounded-2xl border bg-card p-4 sm:p-5";
const tabPanel = "min-w-0 outline-none data-[state=inactive]:hidden";

export function StudentProgress({
  data,
  history,
  exerciseNames,
  today,
  onRace,
  onMax,
}: {
  data: Pick<
    StudentPortalData,
    "assignments" | "workoutEntries" | "races" | "maxes" | "services"
  >;
  history: LoggedSession[];
  exerciseNames: string[];
  today: string;
  onRace: (command: RaceCommand) => Promise<string>;
  onMax: (command: MaxCommand) => Promise<string>;
}) {
  return (
    <Tabs.Root
      defaultValue="carichi"
      className="min-w-0 space-y-4 sm:space-y-5"
    >
      <Tabs.List
        aria-label="Sezioni dei progressi"
        className="grid grid-cols-3 gap-1 rounded-xl border bg-card p-1 sm:inline-grid"
      >
        {tabs.map(({ value, label, Icon }) => (
          <Tabs.Trigger
            key={value}
            value={value}
            className="flex h-11 min-w-0 items-center justify-center gap-1.5 rounded-[9px] px-2 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-primary data-[state=active]:bg-muted data-[state=active]:text-foreground sm:px-4"
          >
            <Icon className="size-4 shrink-0" aria-hidden />
            {label}
          </Tabs.Trigger>
        ))}
      </Tabs.List>
      <Tabs.Content
        value="carichi"
        forceMount
        className={cn(
          tabPanel,
          "grid items-start gap-4 sm:gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(20rem,38%)]",
        )}
      >
        <div className={panel}>
          <WorkoutLoadChart history={history} services={data.services} />
        </div>
        <div className={panel}>
          <MaxesPanel
            maxes={data.maxes ?? []}
            exerciseNames={exerciseNames}
            today={today}
            onCommand={onMax}
          />
        </div>
      </Tabs.Content>
      <Tabs.Content value="storico" forceMount className={cn(tabPanel, panel)}>
        <WorkoutHistory
          assignments={data.assignments}
          entries={data.workoutEntries ?? []}
        />
      </Tabs.Content>
      <Tabs.Content value="gare" forceMount className={cn(tabPanel, panel)}>
        <RacesPanel
          title="Le mie gare"
          races={data.races ?? []}
          today={today}
          onCommand={onRace}
        />
      </Tabs.Content>
    </Tabs.Root>
  );
}
