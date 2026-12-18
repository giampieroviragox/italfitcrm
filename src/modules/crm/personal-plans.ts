import type { PlanAssignment, WorkoutPlan } from "./fitness-model.ts";
import type { CrmState } from "./model.ts";
import { currentSubscription, defaultPlanCoachId } from "./online-coaching.ts";
import {
  activePlans,
  assignmentPeriod,
  assignmentTrack,
  cycleEnd,
  nextCycleStart,
  periodsOverlap,
} from "./plan-cycles.ts";

/**
 * A personalized plan belongs to one client: publishing it gives it to them
 * on their next four-week cycle, without a separate «assign» step (decided by
 * the user on 14/12/2026). Editing a published plan updates what the client
 * sees in the cycles not finished yet.
 */

const personalTrack = (state: CrmState, studentId: string) =>
  activePlans(state.assignments).filter(
    (a) => a.studentId === studentId && !a.guidedCategory,
  );

/** First day of the client's next personal cycle. */
export function nextPersonalStart(
  state: CrmState,
  studentId: string,
  today: string,
) {
  const student = state.students.find((s) => s.id === studentId);
  return nextCycleStart(
    personalTrack(state, studentId),
    today,
    currentSubscription(student?.onlineSubscriptions, today)?.startsOn,
  );
}

const snapshotOf = (plan: WorkoutPlan): PlanAssignment["snapshot"] =>
  structuredClone({
    title: plan.title,
    description: plan.description,
    sessions: plan.sessions,
    ...(plan.program ? { program: plan.program } : {}),
    ...(plan.loadBasis ? { loadBasis: plan.loadBasis } : {}),
  });

/**
 * Saves a published personalized plan for its client: the first time it is
 * placed on the cycle starting `startsOn`; afterwards the cycles that are
 * running or still to come get the new version. An archived cycle is updated
 * too, but stays archived: only «Ripristina» gives it back to the client.
 */
export function publishPersonalPlan(
  state: CrmState,
  plan: WorkoutPlan,
  startsOn: string,
  today: string,
  now = new Date(),
): CrmState {
  if (!plan.studentId || plan.status !== "published") return state;
  const own = (state.assignments ?? []).filter((a) => a.planId === plan.id);
  if (own.length)
    return {
      ...state,
      assignments: (state.assignments ?? []).map((a) =>
        a.planId === plan.id && assignmentPeriod(a).endsOn >= today
          ? { ...a, snapshot: snapshotOf(plan) }
          : a,
      ),
    };
  const period = { startsOn, endsOn: cycleEnd(startsOn) };
  const clash = personalTrack(state, plan.studentId).find((a) =>
    periodsOverlap(assignmentPeriod(a), period),
  );
  if (clash)
    throw new Error(
      `Il ciclo si sovrappone a «${clash.snapshot.title}» (fino al ${assignmentPeriod(clash).endsOn.split("-").reverse().join("/")}): scegli un inizio successivo.`,
    );
  const student = state.students.find((s) => s.id === plan.studentId);
  const coachId = student
    ? defaultPlanCoachId(state, student, startsOn)
    : undefined;
  const assignment: PlanAssignment = {
    id: crypto.randomUUID(),
    studentId: plan.studentId,
    planId: plan.id,
    month: startsOn.slice(0, 7),
    startsOn,
    endsOn: period.endsOn,
    ...(coachId ? { coachId } : {}),
    createdAt: now.toISOString(),
    snapshot: snapshotOf(plan),
  };
  return {
    ...state,
    assignments: [...(state.assignments ?? []), assignment],
  };
}

/**
 * Archives an assigned plan or brings it back. Nothing is deleted: while it is
 * archived the student does not see it and its cycle is free again. Restoring
 * it fails if another plan has taken those days in the meantime.
 */
export function archiveAssignment(
  state: CrmState,
  id: string,
  archived: boolean,
  now = new Date(),
): CrmState {
  const target = state.assignments?.find((a) => a.id === id);
  if (!target) throw new Error("Il piano è cambiato. Aggiorna la pagina.");
  if (!archived) {
    const clash = activePlans(state.assignments).find(
      (a) =>
        a.id !== id &&
        a.studentId === target.studentId &&
        assignmentTrack(a) === assignmentTrack(target) &&
        periodsOverlap(assignmentPeriod(a), assignmentPeriod(target)),
    );
    if (clash)
      throw new Error(
        `In quelle settimane c’è già «${clash.snapshot.title}»: archivialo prima di ripristinare questo.`,
      );
  }
  return {
    ...state,
    assignments: state.assignments!.map((a) => {
      if (a.id !== id) return a;
      const next = { ...a };
      if (archived) next.archivedAt = now.toISOString();
      else delete next.archivedAt;
      return next;
    }),
  };
}
