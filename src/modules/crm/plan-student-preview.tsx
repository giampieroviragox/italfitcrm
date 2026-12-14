"use client";

import { studentTestResults } from "./progress-records";
import { packagePlace } from "./online-coaching";
import { Eye } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import type { PlanAssignment, WorkoutPlan } from "./fitness-model";
import { todayRome } from "./fitness-logic";
import { publicStudentCoach } from "./student-coach";
import { StudentPlan } from "./student-plan";
import { useCrm, useStudentDetail } from "./store";

type Props =
  | { assignment: PlanAssignment; plan?: never }
  | { assignment?: never; plan: WorkoutPlan & { studentId: string } };

export function PlanStudentPreview(props: Props) {
  const studentId = props.assignment
    ? props.assignment.studentId
    : props.plan.studentId;
  const visible = useCrm().students.some((student) => student.id === studentId);
  if (!visible) return null;
  return (
    <Sheet>
      <SheetTrigger asChild>
        <Button type="button" variant="outline" size="sm">
          <Eye aria-hidden />
          Vedi come studente
        </Button>
      </SheetTrigger>
      <SheetContent className="student-area gap-0 bg-background data-[side=right]:w-full data-[side=right]:sm:max-w-5xl">
        <SheetHeader className="shrink-0 border-b pr-14">
          <SheetTitle>Anteprima studente</SheetTitle>
          <SheetDescription>Sola lettura</SheetDescription>
        </SheetHeader>
        <div className="min-h-0 flex-1 overflow-y-auto p-4 pb-[calc(1.5rem+env(safe-area-inset-bottom))] sm:p-6">
          <PreviewContent {...props} studentId={studentId} />
        </div>
      </SheetContent>
    </Sheet>
  );
}

function PreviewContent(props: Props & { studentId: string }) {
  const state = useCrm();
  const { loading, failed, retry } = useStudentDetail(
    props.studentId,
    Boolean(props.assignment),
  );
  const student = state.students.find((s) => s.id === props.studentId);
  if (loading) return <p role="status">Caricamento anteprima…</p>;
  if (!student) return <p role="status">Studente non disponibile.</p>;
  const assignment = props.assignment ?? {
    id: props.plan.id,
    studentId: student.id,
    planId: props.plan.id,
    month: (props.plan.program?.startsOn ?? todayRome()).slice(0, 7),
    createdAt: "",
    snapshot: props.plan,
  };
  return (
    <>
      {failed && (
        <div className="mb-4 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
          <p role="status">Progressi dell’allenamento non disponibili.</p>
          <Button type="button" size="sm" variant="outline" onClick={retry}>
            Riprova
          </Button>
        </div>
      )}
      <StudentPlan
        assignment={assignment}
        coach={publicStudentCoach(state.admins)}
        entries={props.assignment ? student.workoutEntries : undefined}
        maxes={student.maxes}
        testResults={studentTestResults(student)}
        place={(() => {
          const place =
            props.assignment &&
            packagePlace(
              props.assignment,
              state.assignments ?? [],
              student.onlineSubscriptions,
            );
          return place
            ? `Programma ${place.number} di ${place.total}`
            : undefined;
        })()}
        preview={props.assignment ? "assignment" : "plan"}
      />
    </>
  );
}
