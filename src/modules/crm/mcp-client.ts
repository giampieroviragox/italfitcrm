import type { ChatAuthor, ChatMessage } from "./chat.ts";
import { chatAuthorKey } from "./chat.ts";
import { callName, nicknamePropertyId } from "./coaching-notices.ts";
import { coachingRows, coachingTodo } from "./coaching-todo.ts";
import { todayRome } from "./fitness-logic.ts";
import { runnerPace } from "./run-paces.ts";
import type { CrmState, CrmStudent } from "./model.ts";
import { formatPropertyValue } from "./model.ts";
import {
  assignmentsInPeriod,
  currentSubscription,
  includedPlans,
  plansDelivered,
  subscriptionStatus,
  subscriptionStatusLabels,
} from "./online-coaching.ts";
import {
  activePlans,
  assignmentPeriod,
  byStart,
  cycleEnd,
  guidedLabel,
  nextCycleStart,
} from "./plan-cycles.ts";
import { ageOn, birthDatePropertyId } from "./student-age.ts";
import { coachName } from "./student-coach.ts";
import { studentTierLabel } from "./student-tiers.ts";
import { studentAccess } from "./tier-access.ts";
import { currentMaxes } from "./workout-log.ts";
import {
  bodyMetrics,
  estimatedPaces,
  formatDuration,
  paceLabel,
  runDistances,
  measurementSeries,
  studentTestResults,
  testHistory,
  testValueLabel,
} from "./progress-records.ts";

/**
 * What the connector reads about one client to prepare the next plan:
 * profile, package, cycles, maxes, races and the staff notes. Contacts (email,
 * phone, links) and amounts of money are left out.
 */

const name = (s: Pick<CrmStudent, "firstName" | "lastName">) =>
  `${s.firstName} ${s.lastName}`.trim();
const contactTypes = new Set(["email", "phone", "url"]);

export type McpClientProfile =
  { trovato: false; motivo: string } | ReturnType<typeof clientProfile>;

export function mcpClientProfile(
  state: CrmState,
  studentId: string,
  today = todayRome(),
): McpClientProfile {
  const student = state.students.find((s) => s.id === studentId && !s.archived);
  if (!student)
    return {
      trovato: false,
      motivo: "Studente non trovato. Usa cerca_studenti per ottenere l’ID.",
    };
  return clientProfile(state, student, today);
}

function clientProfile(state: CrmState, student: CrmStudent, today: string) {
  const services = studentAccess(state, student);
  const personal = activePlans(state.assignments).filter(
    (a) => a.studentId === student.id && !a.guidedCategory,
  );
  const subscription = currentSubscription(student.onlineSubscriptions, today);
  const age = ageOn(
    String(student.properties?.[birthDatePropertyId] ?? ""),
    today,
  );
  const nickname = student.properties?.[nicknamePropertyId];
  const properties = Object.fromEntries(
    state.properties
      .filter(
        (p) =>
          !p.archived &&
          !p.deleted &&
          !contactTypes.has(p.type) &&
          p.id !== birthDatePropertyId &&
          p.id !== nicknamePropertyId,
      )
      .flatMap((p): [string, string][] => {
        const text = formatPropertyValue(p, student.properties?.[p.id]);
        return text === "—" ? [] : [[p.name, text]];
      }),
  );
  let pacchetto;
  if (subscription) {
    const assigned = assignmentsInPeriod(personal, student.id, subscription);
    const delivered = plansDelivered(assigned, subscription);
    const included = includedPlans(subscription);
    const nextStart = nextCycleStart(personal, today, subscription.startsOn);
    pacchetto = {
      durataMesi: subscription.durationMonths,
      inizio: subscription.startsOn,
      fine: subscription.endsOn,
      stato: subscriptionStatusLabels[subscriptionStatus(subscription, today)],
      pianiInclusi: included,
      pianiConsegnati: delivered,
      ...(subscription.plansBefore
        ? { diCuiPrimaDelCrm: subscription.plansBefore }
        : {}),
      pianiRimanenti: Math.max(0, included - delivered),
      prossimoCiclo: {
        inizio: nextStart,
        fine: cycleEnd(nextStart),
        numeroPiano: delivered + 1,
        inclusoNelPacchetto:
          delivered < included && nextStart <= subscription.endsOn,
      },
    };
  }
  return {
    trovato: true as const,
    id: student.id,
    nome: name(student),
    /** How the coach calls the client in messages (e.g. «Chicca»). */
    nomeConfidenziale:
      typeof nickname === "string" && nickname.trim()
        ? nickname.trim()
        : callName(student),
    ...(age === null ? {} : { eta: age }),
    tier: studentTierLabel(student, state.tiers),
    servizi: {
      pianiPersonalizzati: Boolean(services.coaching),
      programmiGuidati: Boolean(services.guided),
      lezioniInSede: services.lessons,
    },
    coachDiRiferimento: coachName(student.coach) || "Giorgio Galbiati",
    clienteDal: student.joinedAt,
    proprieta: properties,
    pacchetto: pacchetto ?? null,
    storicoPacchetti: (student.onlineSubscriptions ?? []).map((s) => ({
      durataMesi: s.durationMonths,
      inizio: s.startsOn,
      fine: s.endsOn,
    })),
    cicli: byStart(
      activePlans(state.assignments).filter((a) => a.studentId === student.id),
    ).map((a) => ({
      inizio: assignmentPeriod(a).startsOn,
      fine: assignmentPeriod(a).endsOn,
      titolo: a.snapshot.title,
      ...(a.guidedCategory
        ? {
            programmaGuidato: guidedLabel(a.guidedCategory),
            ...(a.level ? { livello: a.level } : {}),
          }
        : {}),
    })),
    programmiGuidati: (student.guidedPrograms ?? []).map((g) => ({
      programma: guidedLabel(g.category),
      ...(g.level ? { livello: g.level } : {}),
    })),
    massimali: currentMaxes(student.maxes ?? []).map((m) => ({
      esercizio: m.exercise,
      attuali: Object.fromEntries(
        ([1, 3, 5] as const).flatMap((rm) => {
          const r = m.latest[rm];
          return r ? [[`${rm}RM`, { kg: r.kg, data: r.date }]] : [];
        }),
      ),
      storico: m.history.map((r) => ({ rm: r.reps, kg: r.kg, data: r.date })),
    })),
    misure: bodyMetrics.flatMap((metric) => {
      const points = measurementSeries(student, metric.key);
      if (!points.length) return [];
      return [
        {
          misura: `${metric.label} (${metric.unit})`,
          valori: points.map((p) => ({ data: p.date, valore: p.value })),
        },
      ];
    }),
    test: testHistory(studentTestResults(student)).map((h) => ({
      test: h.test.label,
      ultimo: {
        data: h.latest.date,
        risultato: testValueLabel(h.test, h.latest.value),
      },
      migliore: {
        data: h.best.date,
        risultato: testValueLabel(h.test, h.best.value),
      },
      storico: h.results.map((r) => ({
        data: r.date,
        risultato: testValueLabel(h.test, r.value),
        ...(r.loadKg ? { caricoKg: r.loadKg } : {}),
        ...(r.notes ? { note: r.notes } : {}),
      })),
    })),
    ritmi: runDistances.flatMap((d) => {
      const own = runnerPace(studentTestResults(student), d.km);
      return own
        ? [
            {
              distanza: d.label,
              ritmo: paceLabel(own.pace),
              ...(own.result
                ? {
                    tempo: formatDuration(own.result.value),
                    data: own.result.date,
                  }
                : { stimato: true }),
            },
          ]
        : [];
    }),
    ritmiStimati: estimatedPaces(studentTestResults(student)),
    gare: (student.races ?? [])
      .toSorted((a, b) => a.date.localeCompare(b.date))
      .map((r) => ({
        nome: r.name,
        data: r.date,
        luogo: r.location,
        ...(r.notes ? { note: r.notes } : {}),
        passata: r.date < today,
      })),
    questionarioIniziale:
      student.intake?.status === "submitted"
        ? "inviato (leggi_questionario_iniziale)"
        : student.intake
          ? "in compilazione"
          : "assente",
    // Oldest first, as written: long notes are split into consecutive parts.
    noteDelloStaff: (student.notes ?? [])
      .toSorted((a, b) => a.createdAt.localeCompare(b.createdAt))
      .slice(-30)
      .map((n) => ({
        data: n.createdAt.slice(0, 10),
        ...(n.actorName ? { autore: n.actorName } : {}),
        testo: n.text,
      })),
  };
}

/** Chat messages as the connector reads them: who wrote, when, what. */
export function mcpChatMessages(
  messages: ChatMessage[],
  authors: Record<string, ChatAuthor>,
) {
  return messages.map((m) => ({
    numero: m.seq,
    data: m.createdAt,
    autore:
      m.authorKind === "student"
        ? "cliente"
        : `coach (${authors[chatAuthorKey(m.authorKind, m.authorRecord)]?.name ?? "team"})`,
    testo: m.body,
    ...((m.photos?.length ?? (m.photo ? 1 : 0))
      ? { foto: m.photos?.length ?? 1 }
      : {}),
  }));
}

/** The «Da fare» list of Coaching online: next plans to prepare, soonest first. */
export function mcpPlansToPrepare(state: CrmState, today = todayRome()) {
  return coachingTodo(state, coachingRows(state, today), today).map((r) => ({
    studenteId: r.student.id,
    nome: name(r.student),
    nomeConfidenziale: callName(r.student),
    inizioProssimoCiclo: r.due.dueOn,
    fineProssimoCiclo: cycleEnd(r.due.dueOn),
    piano: `${plansDelivered(r.assigned, r.subscription) + 1} di ${includedPlans(r.subscription)}`,
    inRitardo: r.due.dueOn <= today,
    ultimoPiano:
      byStart(
        activePlans(state.assignments).filter(
          (a) => a.studentId === r.student.id && !a.guidedCategory,
        ),
      ).at(-1)?.snapshot.title ?? null,
  }));
}
