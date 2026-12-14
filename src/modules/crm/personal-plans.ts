import type { PlanAssignment, WorkoutPlan } from "./fitness-model.ts";
import type { CrmState } from "./model.ts";
import { currentSubscription, defaultPlanCoachId } from "./online-coaching.ts";
import {
  assignmentPeriod,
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
  (state.assignments ?? []).filter(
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
 * running or still to come get the new version.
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
