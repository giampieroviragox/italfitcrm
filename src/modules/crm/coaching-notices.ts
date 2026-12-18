import type { CrmState, CrmStudent } from "./model.ts";
import {
  assignmentsInPeriod,
  includedPlans,
  plansDelivered,
  subscriptionForDate,
  type OnlineSubscription,
} from "./online-coaching.ts";
import {
  activePlans,
  assignmentPeriod,
  dueWithinDays,
  shiftDay,
} from "./plan-cycles.ts";

/**
 * Automatic chat messages of the online coaching (Giorgio, 30/11/2026): one
 * week before a new four-week cycle the coach asks the client if there is
 * anything to tell; when the package is ending he asks how it went and if
 * they want to go on. Each message is sent once per cycle.
 */

/** «Nome confidenziale»: how the coach calls the client (e.g. «Chicca»). */
export const nicknamePropertyId = "nome-confidenziale";

/** The name used in automatic messages: the nickname, else the first name. */
export function callName(
  student: Pick<CrmStudent, "firstName" | "properties">,
) {
  const nickname = student.properties?.[nicknamePropertyId];
  return (
    (typeof nickname === "string" ? nickname.trim() : "") ||
    student.firstName.trim()
  );
}

export type CoachingNoticeKind = "renewal" | "end";
export interface CoachingNotice {
  kind: CoachingNoticeKind;
  student: CrmStudent;
  /** First day after the running cycle: the new program or the end of the package. */
  nextOn: string;
  subscription: OnlineSubscription;
  /** Team member who signs the message: the coach of the subscription. */
  coachId: string;
  /** Unique per student and cycle: the same notice is never sent twice. */
  key: string;
  body: string;
}

export function noticeBody(kind: CoachingNoticeKind, name: string) {
  const hello = name ? `Ciao ${name}` : "Ciao";
  return kind === "renewal"
    ? `${hello}, tra una settimana rinnoviamo il programma! C’è qualcosa in particolare che vuoi dirmi?`
    : `${hello}, tra una settimana si chiude il tuo pacchetto. Com’è andato questo percorso? Fammi sapere se vuoi continuare insieme!`;
}

/**
 * Clients whose personal cycle ends within the next week: a renewal message
 * when their package includes another plan, an end-of-package message
 * otherwise. Guided programs and clients without a subscription are left out.
 */
export function coachingNotices(
  state: CrmState,
  today: string,
): CoachingNotice[] {
  const notices: CoachingNotice[] = [];
  for (const student of state.students) {
    if (student.archived || student.accessDisabled) continue;
    const subscriptions = student.onlineSubscriptions ?? [];
    if (!subscriptions.length) continue;
    const personal = activePlans(state.assignments).filter(
      (a) => a.studentId === student.id && !a.guidedCategory,
    );
    const periods = personal.map(assignmentPeriod);
    const running = periods.find(
      (p) => p.startsOn <= today && today <= p.endsOn,
    );
    if (!running) continue;
    const nextOn = shiftDay(running.endsOn, 1);
    // From seven days before the next cycle until the day before it: a missed
    // day of the scheduler still sends the message, once.
    if (today < shiftDay(nextOn, -dueWithinDays) || today >= nextOn) continue;
    const current = subscriptionForDate(subscriptions, running.startsOn);
    const next = subscriptionForDate(subscriptions, nextOn);
    const continues =
      next !== undefined &&
      plansDelivered(
        assignmentsInPeriod(personal, student.id, next).filter(
          (a) => assignmentPeriod(a).startsOn < nextOn,
        ),
        next,
      ) < includedPlans(next);
    const subscription = continues ? next! : (current ?? next);
    if (!subscription) continue;
    const kind: CoachingNoticeKind = continues ? "renewal" : "end";
    notices.push({
      kind,
      student,
      nextOn,
      subscription,
      coachId: subscription.coachId,
      key: `${kind}:${student.id}:${nextOn}`,
      body: noticeBody(kind, callName(student)),
    });
  }
  return notices;
}
