import type { CrmState } from "./model.ts";
import {
  assignmentsInPeriod,
  currentSubscription,
  includedPlans,
  plansDelivered,
  subscriptionStatus,
} from "./online-coaching.ts";
import { shiftDay, trackDue, type CycleDue } from "./plan-cycles.ts";

/** Coaching online clients with the subscription that matters today. */
export function coachingRows(state: CrmState, today: string) {
  return state.students
    .filter((s) => !s.archived && s.onlineSubscriptions?.length)
    .map((student) => {
      const subscription = currentSubscription(
        student.onlineSubscriptions,
        today,
      )!;
      return {
        student,
        subscription,
        status: subscriptionStatus(subscription, today),
        assigned: assignmentsInPeriod(
          state.assignments ?? [],
          student.id,
          subscription,
        ),
      };
    });
}
export type CoachingRow = ReturnType<typeof coachingRows>[number];

/** Clients whose next four-week plan has to be prepared, soonest first. */
export function coachingTodo(
  state: CrmState,
  rows: CoachingRow[],
  today: string,
) {
  return rows
    .flatMap((r) => {
      if (r.status === "expired") return [];
      if (
        r.status === "upcoming" &&
        r.subscription.startsOn > shiftDay(today, 7)
      )
        return [];
      const due = trackDue(
        (state.assignments ?? []).filter(
          (a) => a.studentId === r.student.id && !a.guidedCategory,
        ),
        today,
        r.subscription.startsOn,
      );
      if (
        due.state !== "due" ||
        due.dueOn > r.subscription.endsOn ||
        plansDelivered(r.assigned, r.subscription) >=
          includedPlans(r.subscription)
      )
        return [];
      return [{ ...r, due: due as Extract<CycleDue, { state: "due" }> }];
    })
    .toSorted((a, b) => a.due.dueOn.localeCompare(b.due.dueOn));
}
