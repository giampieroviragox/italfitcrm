import { studentTierIds, studentTierLabel } from "./student-tiers.ts";
import {
  bodyMetrics,
  fitnessTest,
  testValueLabel,
  type BodyMeasurement,
  type TestResult,
} from "./progress-records.ts";
import {
  displayValue,
  formatPropertyValue,
  type CrmState,
  type CrmStudent,
  type PropertyValue,
} from "./model.ts";
import type { Lesson, PlanAssignment } from "./fitness-model.ts";
import { statusLabels } from "../students/config.ts";
import {
  assignmentCoachId,
  type OnlineSubscription,
  programCoachId,
} from "./online-coaching.ts";
import { formatKg, type MaxRecord } from "./workout-log.ts";
import {
  formatDay,
  guidedLabel,
  levelLabel,
  periodLabel,
  type GuidedEnrollment,
} from "./plan-cycles.ts";
import { overallRatings, sessionLengths, type Race } from "./cycle-feedback.ts";
import type { LessonCharge } from "./lesson-wallet.ts";
import type { ShopPurchase } from "./shop-orders.ts";
import {
  romeDay,
  subscriptionPhase,
  subscriptionPhaseLabels,
  type GuidedSubscription,
} from "./guided-subscriptions.ts";
import { intakeAnswerText, intakeField } from "./intake.ts";

type Change = { text: string; details?: string[] };
const guidedText = (list: GuidedEnrollment[] | undefined) =>
  list?.length
    ? list
        .map(
          (g) =>
            `${guidedLabel(g.category)} (${levelLabel(g.level)}) dal ${formatDay(g.startsOn)}`,
        )
        .join(", ")
    : "—";
/** Cycle dates when known; older plans keep their month. */
const planWhen = (a: PlanAssignment) =>
  a.startsOn ? periodLabel(a) : `mese ${a.month}`;
/** A tier without the prices and openings it carries: not about a student. */
const tierSetup = (tier: CrmState["tiers"][number]) => ({
  ...tier,
  priceList: undefined,
  priceHistory: undefined,
  lessonOpenings: undefined,
});
const different = (a: unknown, b: unknown) =>
  JSON.stringify(a) !== JSON.stringify(b);
const change = (
  label: string,
  before: PropertyValue | undefined,
  after: PropertyValue | undefined,
) => `${label}: ${displayValue(before)} → ${displayValue(after)}`;
const dateTime = (iso: string) =>
  new Intl.DateTimeFormat("it-IT", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Europe/Rome",
  }).format(new Date(iso));
const paymentDay = (iso: string) =>
  new Intl.DateTimeFormat("it-IT", {
    dateStyle: "medium",
    timeZone: "Europe/Rome",
  }).format(new Date(iso));
const lessonLabel = (lesson: Lesson) =>
  `“${lesson.title}” · ${dateTime(lesson.startsAt)}`;
const assignmentDetails = (a: PlanAssignment) => [
  `Piano: “${a.snapshot.title}” · ${planWhen(a)}`,
  ...(a.snapshot.description ? [a.snapshot.description] : []),
  ...a.snapshot.sessions.flatMap((s) => [
    s.name,
    ...s.exercises.map(
      (e) =>
        `${e.name}: ${e.sets} serie × ${e.reps}, recupero ${e.restSeconds}s${e.notes ? ` · ${e.notes}` : ""}${e.videoUrl ? ` · ${e.videoUrl}` : ""}`,
    ),
  ]),
];

/** Events are derived from the saved state, including changes made outside the profile. */
export function studentChanges(
  current: CrmState,
  next: CrmState,
  student: CrmStudent,
): Change[] {
  const old = current.students.find((s) => s.id === student.id);
  const changes: Change[] = [];
  if (!old) changes.push({ text: "Scheda creata" });
  else {
    if (Boolean(old.archived) !== Boolean(student.archived))
      changes.push({
        text: student.archived
          ? "Studente archiviato"
          : "Studente ripristinato",
      });
    if (Boolean(old.accessDisabled) !== Boolean(student.accessDisabled))
      changes.push({
        text: student.accessDisabled
          ? "Accesso alla piattaforma disattivato"
          : "Accesso alla piattaforma riattivato",
      });
    const fields = {
      firstName: "Nome",
      lastName: "Cognome",
      email: "Email",
      phone: "Telefono",
      coach: "Coach",
      joinedAt: "Aggiunto il",
    } as const;
    const details = Object.entries(fields).flatMap(([key, label]) => {
      const k = key as keyof typeof fields;
      return different(old[k], student[k])
        ? [change(label, old[k], student[k])]
        : [];
    });
    if (details.length)
      changes.push({ text: "Anagrafica aggiornata", details });
    if (old.status !== student.status)
      changes.push({
        text: "Stato aggiornato",
        details: [
          change(
            "Stato",
            statusLabels[old.status],
            statusLabels[student.status],
          ),
        ],
      });
    if (different(old.guidedPrograms ?? [], student.guidedPrograms ?? []))
      changes.push({
        text: "Programmi guidati aggiornati",
        details: [
          change(
            "Programmi guidati",
            guidedText(old.guidedPrograms),
            guidedText(student.guidedPrograms),
          ),
        ],
      });
    if (
      different(
        studentTierIds(old).toSorted(),
        studentTierIds(student).toSorted(),
      )
    )
      changes.push({
        text: "Tier aggiornato",
        details: [
          change(
            "Tier",
            studentTierLabel(old, current.tiers),
            studentTierLabel(student, next.tiers),
          ),
        ],
      });
    for (const tierId of studentTierIds(student)) {
      const oldTier = current.tiers.find((t) => t.id === tierId);
      const tier = next.tiers.find((t) => t.id === tierId);
      if (
        studentTierIds(old).includes(tierId) &&
        oldTier &&
        tier &&
        different(tierSetup(oldTier), tierSetup(tier))
      )
        changes.push({
          text: "Configurazione del tier aggiornata",
          details: [
            ...(oldTier.name !== tier.name
              ? [change("Nome", oldTier.name, tier.name)]
              : []),
            ...(oldTier.description !== tier.description
              ? [change("Descrizione", oldTier.description, tier.description)]
              : []),
            ...(different(oldTier.entitlements, tier.entitlements)
              ? [
                  change(
                    "Accesso ai piani",
                    oldTier.entitlements?.plans,
                    tier.entitlements?.plans,
                  ),
                  change(
                    "Accesso alle lezioni",
                    oldTier.entitlements?.lessons,
                    tier.entitlements?.lessons,
                  ),
                  change(
                    "Limite lezioni al mese",
                    oldTier.entitlements?.monthlyBookingLimit ??
                      "Nessun limite",
                    tier.entitlements?.monthlyBookingLimit ?? "Nessun limite",
                  ),
                ]
              : []),
            ...(oldTier.archived !== tier.archived
              ? [tier.archived ? "Tier archiviato" : "Tier ripristinato"]
              : []),
          ],
        });
    }
    const propertyIds = new Set([
      ...Object.keys(old.properties),
      ...Object.keys(student.properties),
    ]);
    const properties = [...propertyIds].flatMap((id) => {
      const before = current.properties.find((p) => p.id === id);
      const after = next.properties.find((p) => p.id === id);
      if (!different(old.properties[id], student.properties[id])) return [];
      return [
        change(
          after?.name ?? before?.name ?? id,
          before
            ? formatPropertyValue(before, old.properties[id])
            : displayValue(old.properties[id]),
          after
            ? formatPropertyValue(after, student.properties[id])
            : displayValue(student.properties[id]),
        ),
      ];
    });
    if (properties.length)
      changes.push({ text: "Proprietà CRM aggiornate", details: properties });
    changes.push(...subscriptionChanges(old, student, next));
    changes.push(...shopChanges(old.shopPurchases, student.shopPurchases));
    changes.push(
      ...guidedSubscriptionChanges(
        old.guidedSubscriptions,
        student.guidedSubscriptions,
      ),
    );
    // Without the values: the history is read by who may not see them.
    if (different(old.billingDetails, student.billingDetails))
      changes.push({ text: "Dati di fatturazione aggiornati", details: [] });
    changes.push(...maxChanges(old, student));
    changes.push(...progressChanges(old, student));
    changes.push(...feedbackChanges(old, student, next));
    changes.push(...raceChanges(old, student));
    changes.push(...intakeChanges(old, student));
    changes.push(...walletChanges(old, student));
    changes.push(
      ...receiptChanges(
        old.onlineReceipts,
        student.onlineReceipts,
        " · Coaching online",
      ),
    );
    for (const p of next.properties) {
      const before = current.properties.find((x) => x.id === p.id);
      if (!before || !different(before, p) || !(p.id in student.properties))
        continue;
      changes.push({
        text: `Proprietà “${before.name}” aggiornata`,
        details: [
          ...(before.name !== p.name
            ? [change("Nome", before.name, p.name)]
            : []),
          ...(before.group !== p.group
            ? [change("Gruppo", before.group, p.group)]
            : []),
          ...(before.description !== p.description
            ? [change("Descrizione", before.description, p.description)]
            : []),
          ...(before.required !== p.required
            ? [change("Obbligatoria", before.required, p.required)]
            : []),
          ...(different(before.options, p.options)
            ? [change("Opzioni", before.options, p.options)]
            : []),
          ...(before.archived !== p.archived
            ? [p.archived ? "Proprietà archiviata" : "Proprietà ripristinata"]
            : []),
        ],
      });
    }
  }
  for (const note of student.notes ?? []) {
    if (!(old?.notes ?? []).some((n) => n.id === note.id))
      changes.push({ text: "Commento aggiunto", details: [note.text] });
  }
  for (const a of current.assignments ?? []) {
    if (
      a.studentId === student.id &&
      !(next.assignments ?? []).some(
        (x) => x.id === a.id && x.studentId === student.id,
      )
    )
      changes.push({
        text: "Assegnazione piano rimossa dalla scheda",
        details: assignmentDetails(a),
      });
  }
  for (const b of current.bookings ?? []) {
    if (
      b.studentId !== student.id ||
      (next.bookings ?? []).some(
        (x) =>
          x.id === b.id &&
          x.studentId === student.id &&
          x.lessonId === b.lessonId,
      )
    )
      continue;
    const lesson = current.lessons?.find((l) => l.id === b.lessonId);
    changes.push({
      text: "Prenotazione rimossa dalla scheda",
      details: lesson ? [lessonLabel(lesson)] : [],
    });
  }
  for (const a of next.assignments ?? []) {
    if (a.studentId !== student.id) continue;
    const before = current.assignments?.find((x) => x.id === a.id);
    if (!different(before, a)) continue;
    const coachBefore = before && assignmentCoachId(current, before),
      coachAfter = assignmentCoachId(next, a);
    if (before && Boolean(before.archivedAt) !== Boolean(a.archivedAt)) {
      changes.push({
        text: a.archivedAt ? "Piano archiviato" : "Piano ripristinato",
        details: [`Piano: “${a.snapshot.title}” · ${planWhen(a)}`],
      });
      continue;
    }
    const coachLine = (id: string | undefined, state: CrmState) =>
      `Coach: ${state.admins.find((x) => x.id === id)?.name ?? "—"}`;
    if (
      before &&
      !different(
        { ...before, coachId: undefined },
        { ...a, coachId: undefined },
      )
    ) {
      if (coachBefore !== coachAfter)
        changes.push({
          text: "Coach del piano aggiornato",
          details: [
            `Piano: “${a.snapshot.title}” · ${planWhen(a)}`,
            `${coachLine(coachBefore, current)} → ${coachLine(coachAfter, next).slice(7)}`,
          ],
        });
      continue;
    }
    changes.push({
      text: before ? "Piano aggiornato" : "Piano assegnato",
      details: [
        ...(before
          ? [
              "Prima",
              ...assignmentDetails(before),
              coachLine(coachBefore, current),
              "Dopo",
            ]
          : []),
        ...assignmentDetails(a),
        coachLine(coachAfter, next),
      ],
    });
  }
  for (const booking of next.bookings ?? []) {
    if (booking.studentId !== student.id) continue;
    const before = current.bookings?.find((b) => b.id === booking.id);
    const lesson = next.lessons?.find((l) => l.id === booking.lessonId);
    if (!lesson) continue;
    if (different(before, booking))
      changes.push({
        text: booking.cancelled
          ? booking.waitingSince
            ? "In lista d’attesa"
            : before?.waitingSince
              ? "Uscita dalla lista d’attesa"
              : "Prenotazione annullata"
          : before?.waitingSince
            ? "Iscritto dalla lista d’attesa"
            : before?.cancelled
              ? "Prenotazione ripristinata"
              : "Lezione prenotata",
        details: [
          lessonLabel(lesson),
          `Coach: ${lesson.coach} · Sede: ${lesson.location}`,
        ],
      });
    const previousLesson = current.lessons?.find(
      (l) => l.id === booking.lessonId,
    );
    // Counting a lesson and how it is paid are logged with the wallet.
    const visible = (l: Lesson) => ({
      ...l,
      settlement: undefined,
      billing: undefined,
    });
    if (previousLesson && different(visible(previousLesson), visible(lesson)))
      changes.push({
        text:
          !previousLesson.cancelled && lesson.cancelled
            ? "Lezione annullata"
            : previousLesson.cancelled && !lesson.cancelled
              ? "Lezione ripristinata"
              : "Lezione aggiornata",
        details: [
          lessonLabel(previousLesson),
          ...(
            [
              ["Titolo", previousLesson.title, lesson.title],
              [
                "Data e ora",
                dateTime(previousLesson.startsAt),
                dateTime(lesson.startsAt),
              ],
              [
                "Durata (minuti)",
                previousLesson.durationMinutes,
                lesson.durationMinutes,
              ],
              ["Posti", previousLesson.capacity, lesson.capacity],
              ["Coach", previousLesson.coach, lesson.coach],
              ["Sede", previousLesson.location, lesson.location],
            ] as const
          ).flatMap(([label, a, b]) =>
            different(a, b) ? [change(label, a, b)] : [],
          ),
        ],
      });
  }
  return changes;
}

const day = (value: string) =>
  new Intl.DateTimeFormat("it-IT", {
    dateStyle: "medium",
    timeZone: "UTC",
  }).format(new Date(`${value}T12:00:00Z`));
const euros = (cents: number) =>
  new Intl.NumberFormat("it-IT", {
    style: "currency",
    currency: "EUR",
    useGrouping: "always",
  }).format(cents / 100);
/** Comes back from the archive instead of being new. */
const wasArchived = (old: CrmStudent, id: string) =>
  Boolean(old.archivedRecords?.some((r) => r.id === id));
function subscriptionDetails(s: OnlineSubscription, state: CrmState) {
  return [
    `Durata: ${s.durationMonths} mesi · ${s.durationMonths} piani inclusi`,
    `Periodo: ${day(s.startsOn)} → ${day(s.endsOn)}`,
    `Coach predefinito: ${state.admins.find((a) => a.id === s.coachId)?.name ?? "—"}`,
    `Prezzo: ${euros(s.price)}`,
  ];
}
function subscriptionChanges(
  old: CrmStudent,
  student: CrmStudent,
  next: CrmState,
): Change[] {
  const before = old.onlineSubscriptions ?? [],
    after = student.onlineSubscriptions ?? [];
  return [
    ...after.flatMap((s) => {
      const previous = before.find((x) => x.id === s.id);
      if (!previous)
        return [
          {
            text: `Abbonamento Coaching online ${wasArchived(old, s.id) ? "ripristinato" : "creato"}`,
            details: subscriptionDetails(s, next),
          },
        ];
      if (!different(previous, s)) return [];
      if (different(previous.programCoaches, s.programCoaches)) {
        const name = (sub: OnlineSubscription, n: string) =>
          next.admins.find((a) => a.id === programCoachId(sub, Number(n)))
            ?.name ?? "—";
        return Object.keys(s.programCoaches ?? {})
          .filter((n) => name(previous, n) !== name(s, n))
          .map((n) => ({
            text: "Coach del programma aggiornato",
            details: [
              `Programma ${n} di ${s.durationMonths}`,
              `Coach: ${name(previous, n)} → ${name(s, n)}`,
            ],
          }));
      }
      const newPayments = (s.payments ?? []).slice(
        previous.payments?.length ?? 0,
      );
      if (
        newPayments.length &&
        !different(
          { ...previous, payments: undefined },
          { ...s, payments: undefined },
        )
      )
        // Payments from an approved receipt are logged with the receipt.
        return newPayments
          .filter((p) => !p.receiptId)
          .map((p) => ({
            text: "Pagamento abbonamento registrato",
            details: [
              `${euros(p.amount)} · Coaching online ${s.durationMonths} mesi`,
              `Incassato il ${paymentDay(p.date)}`,
              ...(p.by ? [`Registrato da ${p.by}`] : []),
            ],
          }));
      const paidBefore = previous.payments ?? [],
        moved = (s.payments ?? []).flatMap((p, i) =>
          paidBefore[i] &&
          paidBefore[i].amount === p.amount &&
          paidBefore[i].date !== p.date
            ? [{ from: paidBefore[i].date, to: p.date, amount: p.amount }]
            : [],
        );
      if (
        moved.length &&
        paidBefore.length === (s.payments ?? []).length &&
        !different(
          { ...previous, payments: undefined },
          { ...s, payments: undefined },
        )
      )
        return moved.map((m) => ({
          text: "Data incasso corretta",
          details: [
            `${euros(m.amount)} · Coaching online ${s.durationMonths} mesi`,
            `Incassato il ${paymentDay(m.from)} → ${paymentDay(m.to)}`,
          ],
        }));
      const was = subscriptionDetails(previous, next),
        now = subscriptionDetails(s, next);
      return [
        {
          text: "Abbonamento Coaching online modificato",
          details: now.flatMap((line, i) =>
            line === was[i]
              ? []
              : [`${was[i]} → ${line.replace(/^[^:]+: /, "")}`],
          ),
        },
      ];
    }),
    ...before
      .filter((s) => !after.some((x) => x.id === s.id))
      .map((s) => ({
        text: "Abbonamento Coaching online archiviato",
        details: subscriptionDetails(s, next),
      })),
  ];
}

const maxLine = (r: MaxRecord) =>
  `${r.exercise} · ${r.reps}RM · ${formatKg(r.kg)} · ${day(r.date)}${r.recordedBy ? ` · inserito da ${r.recordedBy}` : ""}`;
function maxChanges(old: CrmStudent, student: CrmStudent): Change[] {
  const before = old.maxes ?? [],
    after = student.maxes ?? [];
  const added = after.filter((r) => !before.some((x) => x.id === r.id));
  const removed = before.filter((r) => !after.some((x) => x.id === r.id));
  return [
    ...(added.length
      ? [{ text: "Massimale registrato", details: added.map(maxLine) }]
      : []),
    ...(removed.length
      ? [{ text: "Massimale archiviato", details: removed.map(maxLine) }]
      : []),
  ];
}

function progressChanges(old: CrmStudent, student: CrmStudent): Change[] {
  const by = (r: { recordedBy?: string }) =>
    r.recordedBy ? ` · inserito da ${r.recordedBy}` : "";
  const measureLine = (m: BodyMeasurement) =>
    `${day(m.date)} · ${bodyMetrics
      .flatMap((metric) =>
        m[metric.key] === undefined
          ? []
          : [
              `${metric.label} ${String(m[metric.key]).replace(".", ",")} ${metric.unit}`,
            ],
      )
      .join(", ")}${by(m)}`;
  const testLine = (r: TestResult) => {
    const test = fitnessTest(r.test);
    return `${test?.label ?? r.test} · ${test ? testValueLabel(test, r.value) : r.value} · ${day(r.date)}${by(r)}`;
  };
  const diff = <T extends { id: string }>(
    before: T[],
    after: T[],
    added: string,
    removed: string,
    line: (item: T) => string,
  ): Change[] => {
    const plus = after.filter((r) => !before.some((x) => x.id === r.id));
    const minus = before.filter((r) => !after.some((x) => x.id === r.id));
    return [
      ...(plus.length ? [{ text: added, details: plus.map(line) }] : []),
      ...(minus.length ? [{ text: removed, details: minus.map(line) }] : []),
    ];
  };
  return [
    ...diff(
      old.measurements ?? [],
      student.measurements ?? [],
      "Misure registrate",
      "Misure archiviate",
      measureLine,
    ),
    ...diff(
      old.testResults ?? [],
      student.testResults ?? [],
      "Test registrato",
      "Test archiviato",
      testLine,
    ),
  ];
}

function feedbackChanges(
  old: CrmStudent,
  student: CrmStudent,
  next: CrmState,
): Change[] {
  return (student.cycleFeedback ?? []).flatMap((f) => {
    const before = old.cycleFeedback?.find(
      (x) =>
        x.assignmentId === f.assignmentId &&
        x.assignmentCreatedAt === f.assignmentCreatedAt,
    );
    if (before && !different(before, f)) return [];
    const plan = next.assignments?.find((a) => a.id === f.assignmentId);
    return [
      {
        text: before
          ? "Questionario di fine piano aggiornato"
          : "Questionario di fine piano compilato",
        details: [
          ...(plan
            ? [`Piano: “${plan.snapshot.title}” · ${planWhen(plan)}`]
            : []),
          `Com’è andato: ${overallRatings[f.rating as keyof typeof overallRatings]}`,
          `Durata delle sessioni: ${sessionLengths[f.sessionLength]}`,
          `Sessioni a settimana per il prossimo piano: ${f.sessionsPerWeek}`,
          ...(f.changes ? [`Da cambiare: ${f.changes}`] : []),
          ...(f.notes ? [`Note: ${f.notes}`] : []),
        ],
      },
    ];
  });
}
/** Only sending is recorded: drafts are saved often while the student writes. */
function intakeChanges(old: CrmStudent, student: CrmStudent): Change[] {
  const intake = student.intake;
  if (intake?.status !== "submitted" || old.intake?.status === "submitted")
    return [];
  return [
    {
      text: "Questionario iniziale inviato",
      details: ["weightKg", "heightCm", "mainGoal"].flatMap((key) => {
        const field = intakeField(key);
        const value = field && intakeAnswerText(field, intake.answers[key]);
        return value ? [`${field.label}: ${value}`] : [];
      }),
    },
  ];
}
const raceLine = (r: Race) =>
  `${r.name} · ${day(r.date)}${r.location ? ` · ${r.location}` : ""}${r.addedBy ? ` · inserita da ${r.addedBy}` : ""}`;
function raceChanges(old: CrmStudent, student: CrmStudent): Change[] {
  const before = old.races ?? [],
    after = student.races ?? [];
  const added = after.filter((r) => !before.some((x) => x.id === r.id));
  const removed = before.filter((r) => !after.some((x) => x.id === r.id));
  const edited = after.filter((r) => {
    const b = before.find((x) => x.id === r.id);
    return b && different(b, r);
  });
  return [
    ...(added.length
      ? [{ text: "Gara aggiunta", details: added.map(raceLine) }]
      : []),
    ...(edited.length
      ? [{ text: "Gara modificata", details: edited.map(raceLine) }]
      : []),
    ...(removed.length
      ? [{ text: "Gara archiviata", details: removed.map(raceLine) }]
      : []),
  ];
}

const methodLabels = {
  paypal: "PayPal",
  bonifico: "Bonifico",
  contanti: "Di persona",
};
function walletChanges(old: CrmStudent, student: CrmStudent): Change[] {
  const before = old.lessonWallet,
    after = student.lessonWallet;
  if (!after || !different(before, after)) return [];
  const changes: Change[] = [];
  changes.push(...receiptChanges(before?.receipts, after.receipts, ""));
  const line = (l: LessonCharge) =>
    `${l.title} · ${dateTime(l.startsAt)} · ${l.minutes} min · ${l.participants} ${l.participants === 1 ? "partecipante" : "partecipanti"}`;
  const paidHow = (l: LessonCharge) =>
    l.creditId ? "Scalata da un pacchetto" : `Prezzo ${euros(l.price)}`;
  for (const l of after.lessons) {
    const was = before?.lessons.find((x) => x.id === l.id);
    if (!was)
      changes.push({
        text: wasArchived(old, l.id)
          ? "Lezione svolta ripristinata"
          : "Lezione svolta registrata",
        details: [line(l), paidHow(l)],
      });
    else if (was.creditId !== l.creditId || was.price !== l.price)
      changes.push({
        text: "Lezione svolta corretta",
        details: [line(l), `${paidHow(was)} → ${paidHow(l)}`],
      });
  }
  for (const l of before?.lessons ?? [])
    if (!after.lessons.some((x) => x.id === l.id))
      changes.push({
        text: "Lezione svolta archiviata",
        details: [line(l), paidHow(l)],
      });
  for (const c of after.credits)
    for (const a of (c.adjustments ?? []).slice(
      before?.credits.find((x) => x.id === c.id)?.adjustments?.length ?? 0,
    )) {
      const amount = Math.abs(a.amount) / (c.unit === "minutes" ? 60 : 1);
      changes.push({
        text: "Pacchetto corretto",
        details: [
          `${c.name} · ${a.amount > 0 ? "+" : "−"}${amount.toLocaleString("it-IT")} ${c.unit === "minutes" ? "ore" : "lezioni"}`,
          `Motivo: ${a.reason}`,
        ],
      });
    }
  return changes;
}

function shopChanges(
  before: ShopPurchase[] | undefined,
  after: ShopPurchase[] | undefined,
): Change[] {
  return (after ?? [])
    .filter((p) => !before?.some((x) => x.orderId === p.orderId))
    .map((p) => ({
      text: `Acquisto dal sito · ordine n. ${p.orderId}`,
      details: p.items.map(
        (i) => `${i.name} · ${euros(i.amount)} · pagato il ${day(p.paidOn)}`,
      ),
    }));
}

/** Payments and status of the subscriptions to the guided programs. */
function guidedSubscriptionChanges(
  before: GuidedSubscription[] | undefined,
  after: GuidedSubscription[] | undefined,
): Change[] {
  return (after ?? []).flatMap((s) => {
    const prev = before?.find((x) => x.id === s.id);
    const name = `Abbonamento ${guidedLabel(s.category)}`;
    const phase = subscriptionPhase(s);
    const paid = s.payments.filter(
      (p) => !prev?.payments.some((x) => x.id === p.id),
    );
    const refunds = s.payments.flatMap((p) =>
      (p.refunds ?? []).filter(
        (r) =>
          !prev?.payments.some((x) => x.refunds?.some((y) => y.id === r.id)),
      ),
    );
    return [
      ...(!prev || subscriptionPhase(prev) !== phase
        ? [
            {
              text: `${name}: ${subscriptionPhaseLabels[phase].toLowerCase()}`,
              details: s.endsAt
                ? [`Accesso fino al ${day(romeDay(s.endsAt))}`]
                : [],
            },
          ]
        : []),
      ...paid.map((p) => ({
        text: `${name}: pagamento ricevuto`,
        details: [`${euros(p.amount)} · ${day(romeDay(p.date))}`],
      })),
      ...refunds.map((r) => ({
        text: `${name}: rimborso`,
        details: [`${euros(r.amount)} · ${day(romeDay(r.date))}`],
      })),
    ];
  });
}

type ReceiptLike = NonNullable<CrmStudent["onlineReceipts"]>[number];
function receiptChanges(
  before: ReceiptLike[] | undefined,
  after: ReceiptLike[] | undefined,
  suffix: string,
): Change[] {
  const changes: Change[] = [];
  for (const r of after ?? []) {
    const prev = before?.find((x) => x.id === r.id);
    const line = `${euros(r.amount)} · ${methodLabels[r.method]} · pagato il ${day(r.paidOn)}`;
    if (!prev)
      changes.push({
        text: `Pagamento dichiarato dallo studente${suffix}`,
        details: [line, ...(r.note ? [r.note] : [])],
      });
    else if (prev.status !== r.status)
      changes.push({
        text: `${r.status === "approved" ? "Pagamento approvato" : "Pagamento rifiutato"}${suffix}`,
        details: [
          line,
          ...(r.status === "approved" && r.approvedAmount !== r.amount
            ? [`Importo approvato: ${euros(r.approvedAmount ?? 0)}`]
            : []),
          ...(r.rejectionReason ? [`Motivo: ${r.rejectionReason}`] : []),
        ],
      });
  }
  return changes;
}
