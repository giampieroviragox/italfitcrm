import { lessonBilling, lessonSettlement } from "./lesson-wallet.ts";
import {
  availabilityLessonId,
  publishedAvailability,
  withPublishedAvailability,
  availabilityBlocksTime,
} from "./availability-lessons.ts";
import { coachName } from "./student-coach.ts";
import {
  availabilityCapacity,
  maxAvailabilityCapacity,
} from "./availability.ts";
import { normalize, validDate, type CrmState } from "./model.ts";
import type { WorkoutExercise, WorkoutPlan, Lesson } from "./fitness-model.ts";
import { studentAccess, bookingRestriction } from "./tier-access.ts";
import {
  activePlans,
  assignmentPeriod,
  assignmentTrack,
  cycleEnd,
  isGuidedCategory,
  isGuidedLevel,
  periodsOverlap,
} from "./plan-cycles.ts";
export const todayRome = () =>
  new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Rome" }).format(
    new Date(),
  );
export function romeLocal(iso: string): string {
  return new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Europe/Rome",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  })
    .format(new Date(iso))
    .replace(" ", "T");
}
export function romeToIso(local: string): string {
  if (
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(local) ||
    !validDate(local.slice(0, 10))
  )
    throw new Error("Data e ora non valide.");
  const wall = Date.parse(local + "Z");
  const candidates = [60, 120]
    .map((offset) => new Date(wall - offset * 60000).toISOString())
    .filter((iso) => romeLocal(iso) === local);
  if (candidates.length !== 1)
    throw new Error(
      "L’orario coincide con un cambio dell’ora. Scegli un altro orario.",
    );
  return candidates[0]!;
}
export function addDays(date: string, days: number) {
  const d = new Date(date + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
export function weekStart(date: string) {
  const day = new Date(date + "T12:00:00Z").getUTCDay();
  return addDays(date, -((day + 6) % 7));
}
export function overlaps(a: Lesson, b: Lesson) {
  return (
    Date.parse(a.startsAt) <
      Date.parse(b.startsAt) + b.durationMinutes * 60000 &&
    Date.parse(b.startsAt) < Date.parse(a.startsAt) + a.durationMinutes * 60000
  );
}
const obj = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);
const string = (v: unknown) => typeof v === "string";
const list = (v: unknown) => Array.isArray(v);
const exerciseBaseValid = (e: unknown): e is Record<string, unknown> =>
  obj(e) &&
  ["id", "name", "reps", "notes"].every((k) => string(e[k])) &&
  typeof e.sets === "number" &&
  typeof e.restSeconds === "number" &&
  (e.videoUrl === undefined || string(e.videoUrl));
function sessionsValid(value: unknown): boolean {
  return (
    list(value) &&
    value.every(
      (s) =>
        obj(s) &&
        string(s.id) &&
        string(s.name) &&
        (s.week === undefined ||
          (Number.isInteger(s.week) &&
            Number(s.week) >= 1 &&
            Number(s.week) <= 52)) &&
        ["day", "preparation", "cooldown", "guidance", "duration"].every(
          (k) => s[k] === undefined || string(s[k]),
        ) &&
        (s.optional === undefined || typeof s.optional === "boolean") &&
        (s.kind === undefined || s.kind === "run" || s.kind === "strength") &&
        (s.warmup === undefined ||
          (list(s.warmup) &&
            s.warmup.length <= 30 &&
            s.warmup.every(
              (e) =>
                exerciseBaseValid(e) &&
                ["test", "levels", "group", "lift"].every(
                  (key) => e[key] === undefined,
                ),
            ))) &&
        list(s.exercises) &&
        s.exercises.every(
          (e: unknown) =>
            exerciseBaseValid(e) &&
            (e.levels === undefined ||
              (obj(e.levels) &&
                string(e.levels.base) &&
                string(e.levels.advanced) &&
                String(e.levels.base).length <= 500 &&
                String(e.levels.advanced).length <= 500)) &&
            (e.group === undefined ||
              (string(e.group) && String(e.group).length <= 160)) &&
            (e.lift === undefined ||
              (obj(e.lift) &&
                string(e.lift.name) &&
                String(e.lift.name).trim().length >= 1 &&
                String(e.lift.name).length <= 100 &&
                (e.lift.factor === undefined ||
                  (typeof e.lift.factor === "number" &&
                    e.lift.factor >= 0.1 &&
                    e.lift.factor <= 2)))) &&
            (e.test === undefined ||
              (obj(e.test) && [1, 3, 5].includes(Number(e.test.rm)))),
        ),
    )
  );
}
/** Guided block extras: intro, week titles and how percentages turn into kg. */
function blockExtrasValid(v: Record<string, unknown>): boolean {
  return (
    (v.intro === undefined ||
      (string(v.intro) && String(v.intro).length <= 20_000)) &&
    (v.weeks === undefined ||
      (list(v.weeks) &&
        v.weeks.length <= 8 &&
        v.weeks.every(
          (w: unknown) =>
            obj(w) &&
            Number.isInteger(w.week) &&
            Number(w.week) >= 1 &&
            Number(w.week) <= 52 &&
            string(w.title) &&
            String(w.title).length <= 200 &&
            string(w.guidance) &&
            String(w.guidance).length <= 4000,
        ))) &&
    (v.loadBasis === undefined ||
      (obj(v.loadBasis) &&
        [1, 3, 5].includes(Number(v.loadBasis.rm)) &&
        typeof v.loadBasis.factor === "number" &&
        v.loadBasis.factor >= 0.5 &&
        v.loadBasis.factor <= 1.5))
  );
}
function programValid(value: unknown): boolean {
  if (value === undefined) return true;
  return (
    obj(value) &&
    ["goal", "startsOn", "endsOn", "guidance"].every((k) => string(value[k])) &&
    validDate(String(value.startsOn)) &&
    validDate(String(value.endsOn)) &&
    String(value.endsOn) >= String(value.startsOn) &&
    list(value.paceZones) &&
    value.paceZones.length <= 12 &&
    value.paceZones.every(
      (z: unknown) => obj(z) && string(z.name) && string(z.pace),
    )
  );
}
export function isFitnessData(v: Record<string, unknown>): boolean {
  return (
    (v.plans === undefined ||
      (list(v.plans) &&
        v.plans.every(
          (p) =>
            obj(p) &&
            ["id", "title", "description"].every((k) => string(p[k])) &&
            ["draft", "published", "archived"].includes(String(p.status)) &&
            (p.studentId === undefined || string(p.studentId)) &&
            (p.guidedCategory === undefined ||
              isGuidedCategory(p.guidedCategory)) &&
            !(p.studentId !== undefined && p.guidedCategory !== undefined) &&
            (p.publishedAt === undefined || string(p.publishedAt)) &&
            (p.blockNumber === undefined ||
              (p.guidedCategory !== undefined &&
                Number.isInteger(p.blockNumber) &&
                Number(p.blockNumber) >= 1 &&
                Number(p.blockNumber) <= 99)) &&
            blockExtrasValid(p) &&
            sessionsValid(p.sessions) &&
            programValid(p.program),
        ))) &&
    (v.assignments === undefined ||
      (list(v.assignments) &&
        v.assignments.every(
          (a) =>
            obj(a) &&
            ["id", "studentId", "planId", "month", "createdAt"].every((k) =>
              string(a[k]),
            ) &&
            (a.coachId === undefined || string(a.coachId)) &&
            (a.archivedAt === undefined ||
              (string(a.archivedAt) &&
                Number.isFinite(Date.parse(String(a.archivedAt))))) &&
            ((a.startsOn === undefined && a.endsOn === undefined) ||
              (validDate(String(a.startsOn)) && validDate(String(a.endsOn)))) &&
            (a.guidedCategory === undefined ||
              isGuidedCategory(a.guidedCategory)) &&
            (a.blockNumber === undefined ||
              (Number.isInteger(a.blockNumber) &&
                Number(a.blockNumber) >= 1)) &&
            (a.level === undefined || isGuidedLevel(a.level)) &&
            obj(a.snapshot) &&
            blockExtrasValid(a.snapshot) &&
            string(a.snapshot.title) &&
            string(a.snapshot.description) &&
            sessionsValid(a.snapshot.sessions) &&
            programValid(a.snapshot.program),
        ))) &&
    (v.lessons === undefined ||
      (list(v.lessons) &&
        v.lessons.every(
          (l) =>
            obj(l) &&
            ["id", "title", "startsAt", "coach", "location"].every((k) =>
              string(l[k]),
            ) &&
            typeof l.durationMinutes === "number" &&
            typeof l.capacity === "number" &&
            typeof l.cancelled === "boolean" &&
            (l.settlement === undefined ||
              lessonSettlement.safeParse(l.settlement).success) &&
            (l.billing === undefined ||
              lessonBilling.safeParse(l.billing).success) &&
            (l.availability === undefined ||
              (obj(l.availability) &&
                typeof l.availability.adminId === "string")),
        ))) &&
    (v.bookings === undefined ||
      (list(v.bookings) &&
        v.bookings.every(
          (b) =>
            obj(b) &&
            ["id", "studentId", "lessonId", "createdAt"].every((k) =>
              string(b[k]),
            ) &&
            typeof b.cancelled === "boolean" &&
            (b.waitingSince === undefined ||
              (b.cancelled && string(b.waitingSince))),
        )))
  );
}
export function validateSessions(
  plan: Pick<WorkoutPlan, "sessions" | "status">,
) {
  if (!sessionsValid(plan.sessions))
    throw new Error("Sessioni non valide: verifica settimane e campi.");
  if (plan.sessions.length > 52)
    throw new Error("Un piano può avere al massimo 52 sessioni.");
  if (
    plan.status === "published" &&
    (!plan.sessions.length ||
      plan.sessions.some((s) => !s.name.trim() || !s.exercises.length))
  )
    throw new Error(
      "Per pubblicare aggiungi almeno una sessione con esercizi.",
    );
  const ids = new Set<string>();
  for (const s of plan.sessions) {
    if (!s.id || ids.has(s.id)) throw new Error("Sessioni duplicate.");
    ids.add(s.id);
    if (s.exercises.length > 30)
      throw new Error("Massimo 30 esercizi per sessione.");
    for (const exercises of [s.warmup ?? [], s.exercises]) {
      if (new Set(exercises.map((e) => e.id)).size !== exercises.length)
        throw new Error("Esercizi duplicati.");
    }
    const exercises: WorkoutExercise[] = [...(s.warmup ?? []), ...s.exercises];
    for (const e of exercises) {
      if (!e.id) throw new Error("Identificativo esercizio mancante.");
      if (plan.status === "published" && !e.name.trim())
        throw new Error("Inserisci il nome di ogni esercizio.");
      if (
        !Number.isInteger(e.sets) ||
        e.sets < 1 ||
        e.sets > 20 ||
        !Number.isInteger(e.restSeconds) ||
        e.restSeconds < 0 ||
        e.restSeconds > 900
      )
        throw new Error("Serie da 1 a 20; recupero da 0 a 900 secondi.");
      if (
        plan.status === "published" &&
        e.levels &&
        (!e.levels.base.trim() || !e.levels.advanced.trim())
      )
        throw new Error(
          `Indica la versione BASE e AVANZATO di «${e.name || "esercizio"}».`,
        );
      if (plan.status === "published" && !e.levels && !e.reps.trim())
        throw new Error("Indica ripetizioni o durata per ogni esercizio.");
      if (e.videoUrl) {
        try {
          if (!["https:", "http:"].includes(new URL(e.videoUrl).protocol))
            throw new Error();
        } catch {
          throw new Error("Inserisci un link video http o https valido.");
        }
      }
    }
  }
}
export function reconcileFitness(s: CrmState): CrmState {
  return {
    ...s,
    lessons: s.lessons?.map((lesson) => withPublishedAvailability(s, lesson)),
    bookings: (s.bookings ?? []).map((b) =>
      !b.cancelled &&
      s.students.some(
        (student) => student.id === b.studentId && student.archived,
      )
        ? { ...b, cancelled: true }
        : b,
    ),
  };
}
/** The content of an assignment, apart from its coach and from being archived. */
function contentOf<T extends { coachId?: string; archivedAt?: string }>(
  item: T | undefined,
) {
  return item && { ...item, coachId: undefined, archivedAt: undefined };
}
export function assertFitnessTransition(
  previous: CrmState,
  next: CrmState,
  now = Date.now(),
) {
  const plans = next.plans ?? [],
    assignments = next.assignments ?? [],
    lessons = next.lessons ?? [],
    bookings = next.bookings ?? [];
  for (const items of [plans, assignments, lessons, bookings])
    if (
      items.some((x) => !x.id) ||
      new Set(items.map((x) => x.id)).size !== items.length
    )
      throw new Error("Identificativi duplicati o mancanti.");
  for (const plan of plans) {
    if (!plan.title.trim()) throw new Error("Inserisci il nome del piano.");
    validateSessions(plan);
    if (!programValid(plan.program))
      throw new Error("Periodo o dettagli del programma non validi.");
    if (plan.guidedCategory && plan.status === "published") {
      if (!plan.blockNumber)
        throw new Error("Indica il numero del blocco prima di pubblicarlo.");
      if (
        plans.some(
          (other) =>
            other.id !== plan.id &&
            other.status === "published" &&
            other.guidedCategory === plan.guidedCategory &&
            other.blockNumber === plan.blockNumber,
        )
      )
        throw new Error(
          `Il Blocco ${plan.blockNumber} di questo programma è già pubblicato: archivia quello vecchio o cambia numero.`,
        );
    }
  }
  const tracks = new Map<string, typeof assignments>();
  for (const a of activePlans(assignments)) {
    const key = `${a.studentId}:${assignmentTrack(a)}`;
    const others = tracks.get(key) ?? [];
    const clash = others.find((o) =>
      periodsOverlap(assignmentPeriod(o), assignmentPeriod(a)),
    );
    if (clash)
      throw new Error(
        `Il ciclo si sovrappone a un piano già assegnato (${assignmentPeriod(clash).startsOn} → ${assignmentPeriod(clash).endsOn}).`,
      );
    tracks.set(key, [...others, a]);
  }
  for (const a of assignments) {
    const plan = plans.find((p) => p.id === a.planId),
      student = next.students.find((s) => s.id === a.studentId),
      old = previous.assignments?.find((x) => x.id === a.id);
    // Archiving, restoring or reassigning the coach keeps archived plans and students editable.
    const contentChanged =
      JSON.stringify(contentOf(old)) !== JSON.stringify(contentOf(a));
    if (a.coachId !== undefined && !next.admins.some((x) => x.id === a.coachId))
      throw new Error("Il coach del piano non fa parte del team.");
    if (
      a.startsOn !== undefined &&
      (a.endsOn !== cycleEnd(a.startsOn) || a.month !== a.startsOn.slice(0, 7))
    )
      throw new Error("Il ciclo deve durare 4 settimane.");
    if (
      !plan ||
      !student ||
      !/^\d{4}-(0[1-9]|1[0-2])$/.test(a.month) ||
      !Number.isFinite(Date.parse(a.createdAt)) ||
      !a.snapshot.title.trim()
    )
      throw new Error("Assegnazione piano non valida.");
    if (contentChanged && (student.archived || plan.status !== "published"))
      throw new Error(
        "Assegna solo piani pubblicati a studenti non archiviati.",
      );
    if (contentChanged && plan.studentId && plan.studentId !== a.studentId)
      throw new Error("Questo piano appartiene a un altro cliente.");
    if (
      contentChanged &&
      (plan.guidedCategory ?? null) !== (a.guidedCategory ?? null)
    )
      throw new Error("Il programma guidato del piano non corrisponde.");
    if (
      contentChanged &&
      a.guidedCategory &&
      !student.guidedPrograms?.some((g) => g.category === a.guidedCategory)
    )
      throw new Error("Lo studente non segue questo programma guidato.");
    if (
      contentChanged &&
      a.guidedCategory &&
      (!isGuidedLevel(a.level) || a.blockNumber !== plan.blockNumber)
    )
      throw new Error("Blocco o livello del programma guidato non validi.");
    validateSessions({ sessions: a.snapshot.sessions, status: "published" });
    if (!programValid(a.snapshot.program))
      throw new Error("Programma assegnato non valido.");
    if (contentChanged && !studentAccess(next, student).plans)
      throw new Error(
        "Il tier dello studente non include i piani di allenamento.",
      );
  }
  for (const l of lessons) {
    if (
      !l.title.trim() ||
      !l.coach.trim() ||
      !l.location.trim() ||
      !Number.isFinite(Date.parse(l.startsAt)) ||
      !Number.isInteger(l.durationMinutes) ||
      l.durationMinutes < (l.availability ? 1 : 15) ||
      (!l.availability && l.durationMinutes > 240) ||
      !Number.isInteger(l.capacity) ||
      l.capacity < 1 ||
      l.capacity > (l.availability ? maxAvailabilityCapacity : 200)
    )
      throw new Error(
        "Controlla titolo, coach, sala, durata e numero di posti.",
      );
    const old = previous.lessons?.find((x) => x.id === l.id);
    if (
      old?.availability &&
      (JSON.stringify(l.availability) !== JSON.stringify(old.availability) ||
        old.startsAt !== l.startsAt ||
        old.durationMinutes !== l.durationMinutes)
    )
      throw new Error(
        "L’origine della fascia prenotata non può essere modificata.",
      );
    const period = publishedAvailability(next, l);
    if (
      l.availability &&
      (!old ||
        old.startsAt !== l.startsAt ||
        old.durationMinutes !== l.durationMinutes ||
        old.capacity !== l.capacity ||
        (old.cancelled && !l.cancelled)) &&
      (!period ||
        l.capacity !== availabilityCapacity(period) ||
        (!old &&
          l.id !==
            availabilityLessonId(
              l.availability.adminId,
              l.startsAt,
              l.durationMinutes,
            )))
    )
      throw new Error(
        "La fascia non corrisponde a una disponibilità pubblicata.",
      );

    if (
      (!old ||
        old.startsAt !== l.startsAt ||
        (old.cancelled && !l.cancelled)) &&
      Date.parse(l.startsAt) <= now
    )
      throw new Error("Scegli una data e un orario futuri.");
    if (
      availabilityBlocksTime(next, l) &&
      lessons.some(
        (x) =>
          x.id !== l.id &&
          availabilityBlocksTime(next, x) &&
          overlaps(x, l) &&
          (normalize(coachName(x.coach)) === normalize(coachName(l.coach)) ||
            normalize(x.location) === normalize(l.location)),
      )
    )
      throw new Error("Coach o sala sono già occupati in questo orario.");
    if (
      bookings.filter((b) => b.lessonId === l.id && !b.cancelled).length >
      l.capacity
    )
      throw new Error("La capienza non può essere inferiore agli iscritti.");
  }
  if (
    new Set(bookings.map((b) => `${b.lessonId}:${b.studentId}`)).size !==
    bookings.length
  )
    throw new Error("Lo studente è già presente tra gli iscritti.");
  for (const b of bookings) {
    const l = lessons.find((x) => x.id === b.lessonId),
      s = next.students.find((x) => x.id === b.studentId),
      old = previous.bookings?.find((x) => x.id === b.id);
    if (!l || !s || !Number.isFinite(Date.parse(b.createdAt)))
      throw new Error("Iscrizione non valida.");
    const closed = previous.lessons?.some(
      (lesson) =>
        lesson.settlement &&
        (lesson.id === l.id || lesson.id === old?.lessonId),
    );
    if (
      closed &&
      (!old ||
        old.lessonId !== b.lessonId ||
        old.studentId !== b.studentId ||
        old.createdAt !== b.createdAt ||
        (old.cancelled !== b.cancelled && !(s.archived && b.cancelled)))
    )
      throw new Error("La lezione è già chiusa nel wallet.");
    if (
      !b.cancelled &&
      (!old ||
        old.cancelled ||
        old.lessonId !== b.lessonId ||
        old.studentId !== b.studentId)
    ) {
      if (l.cancelled || Date.parse(l.startsAt) <= now || s.archived)
        throw new Error(
          "Puoi iscrivere solo studenti non archiviati a lezioni future disponibili.",
        );
      const restriction = bookingRestriction(next, s.id, l.id, b.id);
      if (restriction) throw new Error(restriction);
    }
    if (!b.cancelled && s.archived)
      throw new Error(
        "Uno studente archiviato non può mantenere iscrizioni attive.",
      );
  }
  const active = bookings.filter(
    (b) =>
      !b.cancelled && lessons.some((l) => l.id === b.lessonId && !l.cancelled),
  );
  for (let i = 0; i < active.length; i++)
    for (let j = i + 1; j < active.length; j++) {
      const a = active[i]!,
        b = active[j]!;
      if (
        a.studentId === b.studentId &&
        overlaps(
          lessons.find((l) => l.id === a.lessonId)!,
          lessons.find((l) => l.id === b.lessonId)!,
        )
      )
        throw new Error(
          "Lo studente ha già un’altra lezione in questo orario.",
        );
    }
}
