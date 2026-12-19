"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { validPropertyValue } from "./model";
import {
  useCrm,
  useHydrated,
  addStudentComment,
  useCan,
  updateStudentMaxes,
  updateStudentProgress,
  updateStudentRaces,
  useStudentDetail,
} from "./store";
import { LocalNotice, FormError, Field, control } from "./ui";
import { useNavigationRequest } from "./use-unsaved-changes";
import { StudentEditor } from "./student-editor";
import { AssignedPlan, ArchiveAssignmentDialog } from "./plans-workspace";
import type { PlanAssignment } from "./fitness-model";
import { lessonDate } from "./lessons-workspace";
import { bookedCharges, bookedFromPacks } from "./lesson-accrual";
import { LessonWalletView } from "./lesson-wallet-view";
import { StudentOverview } from "./student-overview";
import { PaymentHistoryList } from "./payments-workspace";
import { paymentHistory } from "./payment-history";
import { MaxesPanel, WorkoutHistory } from "./workout-log-view";
import { PacesPanel } from "./paces-panel";
import { BodyPanel, TestsPanel } from "./progress-view";
import type { ProgressCommand } from "./progress-records";
import { FeedbackHistory, RacesPanel } from "./cycle-feedback-view";
import { StaffIntake } from "./intake-view";
import { todayRome } from "./fitness-logic";
import { assignmentPeriod } from "./plan-cycles";
import { OnlineCoachingPanel, PlanCoachSelect } from "./online-coaching-view";
import { ChevronRight } from "lucide-react";
import { PageTabs } from "@/components/ui/page-tabs";
import { StudentProfileHeader } from "./student-profile-header";
import { ArchivedRecords } from "./archived-records-view";
import { GuidedProgramLinks } from "./guided-program-links";
import { ReceiptList } from "./receipts-view";
import { coachingOutstanding } from "./online-coaching";
/**
 * Sections of the profile. A section with more parts shows them as a second
 * level; every part keeps its own id, so links with ?tab= keep working.
 */
const sections: {
  id: string;
  label: string;
  parts: { id: string; label: string }[];
}[] = [
  {
    id: "overview",
    label: "Panoramica",
    parts: [{ id: "overview", label: "Panoramica" }],
  },
  {
    id: "data",
    label: "Dati",
    parts: [
      { id: "properties", label: "Scheda" },
      { id: "intake", label: "Questionario iniziale" },
    ],
  },
  {
    id: "coaching",
    label: "Coaching",
    parts: [
      { id: "coaching", label: "Abbonamento" },
      { id: "plans", label: "Piani" },
    ],
  },
  {
    id: "training",
    label: "Progressi",
    parts: [{ id: "training", label: "Progressi" }],
  },
  {
    id: "lessons",
    label: "Lezioni",
    parts: [{ id: "lessons", label: "Lezioni" }],
  },
  {
    id: "payments",
    label: "Pagamenti",
    parts: [{ id: "payments", label: "Pagamenti" }],
  },
  {
    id: "notes",
    label: "Note",
    parts: [
      { id: "notes", label: "Commenti" },
      { id: "history", label: "Cronologia" },
    ],
  },
];
const profileTabs = sections.flatMap((x) => x.parts.map((p) => p.id));
/** Old links keep working after the sections were merged. */
const tabAliases: Record<string, string> = {
  wallet: "payments",
  packages: "lessons",
};
const timestamp = (value: string) =>
  new Intl.DateTimeFormat("it-IT", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Europe/Rome",
  }).format(new Date(value));
async function progressCommand(
  id: string,
  command: ProgressCommand,
): Promise<string> {
  try {
    await updateStudentProgress(id, command);
    return "";
  } catch (e) {
    return (e as Error).message;
  }
}

export function StudentProfile({
  id,
  embedded = false,
  initialTab,
}: {
  id: string;
  embedded?: boolean;
  initialTab?: string;
}) {
  const state = useCrm(),
    hydrated = useHydrated();
  const request = useNavigationRequest();
  const can = useCan();
  const reserved = can("students.private");
  const visibleSections = sections
    .filter(
      (x) =>
        (x.id !== "payments" || can("payments")) &&
        (reserved || !["training", "lessons", "notes"].includes(x.id)),
    )
    .map((x) => ({
      ...x,
      parts: x.parts.filter((p) => reserved || p.id !== "intake"),
    }));
  const [editorVersion, setEditorVersion] = useState(0);
  const [savedMessage, setSavedMessage] = useState("");
  const commentLock = useRef(false);
  const commentList = useRef<HTMLOListElement>(null);
  const [commentPending, setCommentPending] = useState(false);
  const [commentResult, setCommentResult] = useState("");
  const [archivingPlan, setArchivingPlan] = useState<PlanAssignment | null>(
    null,
  );
  const [wantedTab, selectTab] = useState(() => {
      const wanted = initialTab && (tabAliases[initialTab] ?? initialTab);
      return wanted && profileTabs.includes(wanted) ? wanted : "overview";
    }),
    [note, setNote] = useState(""),
    [error, setError] = useState("");
  const setTab = (next: string) => {
    selectTab(next);
    // The address follows the section, so a reload or a shared link opens it.
    if (!embedded) {
      const url = new URL(window.location.href);
      if (next === "overview") url.searchParams.delete("tab");
      else url.searchParams.set("tab", next);
      window.history.replaceState(null, "", url);
    }
  };
  // A link to a part the member may not see opens the overview.
  const section =
    visibleSections.find((x) => x.parts.some((p) => p.id === wantedTab)) ??
    visibleSections[0]!;
  const tab = section.parts.some((p) => p.id === wantedTab)
    ? wantedTab
    : section.parts[0]!.id;
  // On phones the sections scroll sideways: keep the open one in view.
  const tabList = useRef<HTMLDivElement>(null);
  const ready = hydrated && state.students.some((s) => s.id === id);
  useEffect(() => {
    const list = tabList.current;
    const open = list?.querySelector<HTMLElement>('[aria-selected="true"]');
    if (list && open)
      list.scrollLeft =
        open.offsetLeft - (list.clientWidth - open.offsetWidth) / 2;
  }, [section.id, ready]);
  const student = state.students.find((s) => s.id === id);
  const detail = useStudentDetail(id);
  if (!hydrated)
    return (
      <p role="status" className="py-12 text-sm text-muted-foreground">
        Caricamento scheda…
      </p>
    );
  if (!student)
    return (
      <>
        <h1 className="text-xl font-semibold">Studente non trovato.</h1>
        <p className="mt-3 text-sm text-muted-foreground">
          La scheda potrebbe essere stata archiviata o non essere disponibile.
        </p>
        <Button asChild className="mt-6">
          <Link href="/admin/studenti">Tutti gli studenti</Link>
        </Button>
      </>
    );
  // Lessons already counted are in the history of the wallet.
  const openBookings = (state.bookings ?? []).filter(
    (b) =>
      b.studentId === id &&
      !b.cancelled &&
      !state.lessons?.find((l) => l.id === b.lessonId)?.settlement,
  );
  const properties = state.properties.filter((p) => !p.archived),
    missing = properties.filter(
      (p) => p.required && !validPropertyValue(p, student.properties[p.id]),
    );
  const receiptsToApprove = [
    ...(student.lessonWallet?.receipts ?? []),
    ...(student.onlineReceipts ?? []),
  ].some((x) => x.status === "pending");
  const run = async (action: () => void | Promise<void>) => {
    try {
      await action();
      setError("");
    } catch (e) {
      setError((e as Error).message);
    }
  };
  return (
    <>
      <LocalNotice />
      <StudentProfileHeader student={student} />
      <FormError message={error} />
      {missing.length > 0 && (
        <p className="mb-5 rounded-[10px] border border-amber-500/20 bg-amber-500/10 px-3 py-2.5 text-[13px] text-amber-900 dark:text-amber-200">
          Da compilare: {missing.map((p) => p.name).join(", ")}.
        </p>
      )}
      <div className="grid items-start gap-6">
        <div className="min-w-0 space-y-6">
          <div
            ref={tabList}
            role="tablist"
            aria-label="Dettagli studente"
            onKeyDown={(e) => {
              const ids = visibleSections.map((x) => x.id);
              const index = ids.indexOf(section.id);
              const next =
                e.key === "ArrowRight"
                  ? (index + 1) % ids.length
                  : e.key === "ArrowLeft"
                    ? (index + ids.length - 1) % ids.length
                    : e.key === "Home"
                      ? 0
                      : e.key === "End"
                        ? ids.length - 1
                        : -1;
              if (next >= 0) {
                e.preventDefault();
                const target =
                  e.currentTarget.querySelectorAll<HTMLButtonElement>(
                    '[role="tab"]',
                  )[next];
                request(() => {
                  setTab(visibleSections[next]!.parts[0]!.id);
                  target?.focus();
                });
              }
            }}
            className={cn(
              // The tabs stay in view while the content scrolls, and wrap
              // instead of hiding the last tabs off to the right. In the side
              // sheet they stop 12px under its top edge; on the full page,
              // 12px under the 64px app header (which stays above them).
              "sticky z-10 flex max-w-full gap-1 overflow-x-auto rounded-xl border bg-card p-1 shadow-[0_0_0_12px_var(--background)] [scrollbar-width:none] sm:flex-wrap",
              embedded ? "top-3" : "top-[76px]",
            )}
          >
            {visibleSections.map((x) => {
              const selected = x.id === section.id;
              const count = x.id === "notes" ? student.notes?.length : 0;
              return (
                <button
                  type="button"
                  key={x.id}
                  role="tab"
                  tabIndex={selected ? 0 : -1}
                  id={`tab-${x.id}`}
                  aria-selected={selected}
                  aria-controls={`panel-${x.id}`}
                  className={cn(
                    "inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-lg px-3 text-sm font-medium whitespace-nowrap transition-colors focus-visible:outline-offset-[-2px] sm:px-4",
                    selected
                      ? "bg-muted text-foreground"
                      : "text-muted-foreground hover:bg-subtle hover:text-foreground",
                  )}
                  onClick={() => {
                    if (!selected) request(() => setTab(x.parts[0]!.id));
                  }}
                >
                  {x.label}
                  {x.id === "payments" && receiptsToApprove && (
                    <span
                      className="size-1.5 rounded-full bg-[var(--workspace-accent)]"
                      aria-label="Ricevute da approvare"
                    />
                  )}
                  {count ? (
                    <span className="text-xs text-muted-foreground tabular-nums">
                      {count}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>
          {section.parts.length > 1 && (
            <PageTabs
              label={`Parti di ${section.label}`}
              value={tab}
              onChange={(next) => request(() => setTab(next))}
              tabs={section.parts.map((p) => ({
                value: p.id,
                label: p.label,
              }))}
            />
          )}
          {detail.loading &&
            ["overview", "training", "notes", "history"].includes(tab) && (
              <p role="status" className="text-sm text-muted-foreground">
                Caricamento di allenamenti, commenti e cronologia…
              </p>
            )}
          {detail.failed &&
            ["overview", "training", "notes", "history"].includes(tab) && (
              <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                <p role="status">
                  Allenamenti, commenti e cronologia non disponibili.
                </p>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={detail.retry}
                >
                  Riprova
                </Button>
              </div>
            )}
          {tab === "properties" ? (
            <>
              {savedMessage && (
                <p
                  role="status"
                  className="rounded-[10px] bg-emerald-500/10 px-3 py-2.5 text-[13px] text-emerald-800 dark:text-emerald-300"
                >
                  {savedMessage}
                </p>
              )}
              {!can("students.edit") && (
                <p className="rounded-[10px] bg-muted px-3 py-2.5 text-[13px] text-muted-foreground">
                  Sola lettura: il tuo ruolo non può modificare le schede
                  studente.
                </p>
              )}
              <fieldset
                disabled={!can("students.edit")}
                className="min-w-0 disabled:opacity-90"
              >
                <StudentEditor
                  key={`${id}:${editorVersion}`}
                  student={student}
                  close={() => {
                    setEditorVersion((v) => v + 1);
                    setSavedMessage("");
                  }}
                  saved={() => {
                    setEditorVersion((v) => v + 1);
                    setSavedMessage("Modifiche salvate.");
                  }}
                />
              </fieldset>
            </>
          ) : null}
          <section
            role="tabpanel"
            id={`panel-${section.id}`}
            aria-labelledby={`tab-${section.id}`}
            className="space-y-5"
          >
            {tab === "properties" && (
              <>
                {!properties.length && (
                  <p className="rounded-xl border border-dashed px-4 py-6 text-center text-sm text-muted-foreground">
                    Nessuna proprietà personalizzata. Configura i campi in{" "}
                    <Link
                      href="/admin/impostazioni/proprieta"
                      className="text-foreground underline underline-offset-4"
                    >
                      Impostazioni
                    </Link>
                    .
                  </p>
                )}
              </>
            )}
            {tab === "plans" && (
              <>
                <div className="flex items-center justify-between gap-3">
                  <h2 className="text-sm font-medium text-muted-foreground">
                    Piani
                  </h2>
                  <Link
                    href={`/admin/coaching-online/${encodeURIComponent(id)}`}
                    className="text-sm font-medium text-primary underline-offset-4 hover:underline"
                  >
                    Piani del cliente
                  </Link>
                </div>
                {(state.assignments ?? [])
                  .filter((a) => a.studentId === id)
                  .sort(
                    (a, b) =>
                      Number(Boolean(a.archivedAt)) -
                        Number(Boolean(b.archivedAt)) ||
                      assignmentPeriod(b).startsOn.localeCompare(
                        assignmentPeriod(a).startsOn,
                      ),
                  )
                  .map((a) => (
                    <AssignedPlan
                      key={a.id}
                      assignment={a}
                      onArchive={
                        can("plans") ? () => setArchivingPlan(a) : undefined
                      }
                      coachControl={
                        a.guidedCategory ? undefined : (
                          <PlanCoachSelect assignment={a} />
                        )
                      }
                    />
                  ))}
                <ArchiveAssignmentDialog
                  assignment={archivingPlan}
                  close={() => setArchivingPlan(null)}
                />
                {!state.assignments?.some((a) => a.studentId === id) && (
                  <p className="rounded-xl border border-dashed px-4 py-6 text-center text-sm text-muted-foreground">
                    Nessun piano assegnato.
                  </p>
                )}
              </>
            )}
            {tab === "coaching" && (
              <>
                <OnlineCoachingPanel student={student} />
                {can("plans") && <GuidedProgramLinks student={student} />}
              </>
            )}
            {tab === "intake" && <StaffIntake student={student} />}
            {tab === "training" && (
              <div className="space-y-8">
                <FeedbackHistory
                  assignments={(state.assignments ?? []).filter(
                    (a) => a.studentId === id,
                  )}
                  feedback={student.cycleFeedback ?? []}
                />
                <RacesPanel
                  races={student.races ?? []}
                  today={todayRome()}
                  staff
                  onCommand={
                    student.archived
                      ? undefined
                      : async (command) => {
                          try {
                            await updateStudentRaces(id, command);
                            return "";
                          } catch (e) {
                            return (e as Error).message;
                          }
                        }
                  }
                />
                <WorkoutHistory
                  assignments={(state.assignments ?? []).filter(
                    (a) => a.studentId === id,
                  )}
                  entries={student.workoutEntries ?? []}
                  emptyText="Lo studente non ha ancora registrato allenamenti."
                />
                <MaxesPanel
                  maxes={student.maxes ?? []}
                  exerciseNames={[
                    ...new Set(
                      (state.assignments ?? [])
                        .filter((a) => a.studentId === id)
                        .flatMap((a) =>
                          a.snapshot.sessions
                            .filter((s) => s.kind !== "run")
                            .flatMap((s) =>
                              s.exercises.map((e) => e.name.trim()),
                            ),
                        ),
                    ),
                  ].toSorted((a, b) => a.localeCompare(b, "it"))}
                  today={todayRome()}
                  staff
                  onCommand={
                    student.archived
                      ? undefined
                      : async (command) => {
                          try {
                            await updateStudentMaxes(id, command);
                            return "";
                          } catch (e) {
                            return (e as Error).message;
                          }
                        }
                  }
                />
                <PacesPanel
                  data={student}
                  today={todayRome()}
                  staff
                  onCommand={
                    student.archived
                      ? undefined
                      : (command) => progressCommand(id, command)
                  }
                />
                <BodyPanel
                  data={student}
                  today={todayRome()}
                  staff
                  onCommand={
                    student.archived
                      ? undefined
                      : (command) => progressCommand(id, command)
                  }
                />
                <TestsPanel
                  data={student}
                  today={todayRome()}
                  staff
                  onCommand={
                    student.archived
                      ? undefined
                      : (command) => progressCommand(id, command)
                  }
                />
              </div>
            )}
            {tab === "training" && (
              <ArchivedRecords
                student={student}
                kinds={["max", "measurement", "test", "race"]}
                editable={!student.archived}
              />
            )}
            {tab === "overview" && (
              <StudentOverview
                student={student}
                state={state}
                open={(next) => request(() => setTab(next))}
              />
            )}
            {tab === "lessons" && (
              <div className="space-y-8">
                {can("payments") && (
                  <LessonWalletView
                    only="lessons"
                    wallet={student.lessonWallet}
                    booked={bookedFromPacks(
                      bookedCharges(state, student).charges.values(),
                    )}
                    staff={{ studentId: id, archived: !!student.archived }}
                  />
                )}
                {can("payments") && (
                  <ArchivedRecords
                    student={student}
                    kinds={["lesson"]}
                    editable={!student.archived}
                  />
                )}
                <section>
                  <h2 className="mb-3 text-base font-semibold">
                    Lezioni prenotate
                  </h2>
                  {openBookings.length ? (
                    <ul className="divide-y rounded-2xl border bg-card px-4">
                      {openBookings.map((b) => {
                        const l = state.lessons?.find(
                          (l) => l.id === b.lessonId,
                        );
                        return l ? (
                          <li key={b.id}>
                            <Link
                              className="flex items-center justify-between gap-3 py-3 text-sm hover:underline"
                              href={`/admin/lezioni/${encodeURIComponent(l.id)}`}
                            >
                              <span className="min-w-0">
                                <span className="block font-medium">
                                  {l.title}
                                  {l.cancelled ? " · Annullata" : ""}
                                </span>
                                <span className="block text-muted-foreground first-letter:uppercase">
                                  {lessonDate(l.startsAt)}
                                </span>
                              </span>
                              <ChevronRight
                                className="size-4 shrink-0 text-muted-foreground"
                                aria-hidden
                              />
                            </Link>
                          </li>
                        ) : null;
                      })}
                    </ul>
                  ) : (
                    <p className="rounded-2xl border border-dashed px-4 py-6 text-center text-sm text-muted-foreground">
                      Nessuna lezione prenotata.
                    </p>
                  )}
                </section>
              </div>
            )}
            {tab === "payments" && can("payments") && (
              <div className="space-y-8">
                <LessonWalletView
                  only="payments"
                  wallet={student.lessonWallet}
                  staff={{ studentId: id, archived: !!student.archived }}
                />
                {(can("coaching") || can("accounting.online")) &&
                  (student.onlineReceipts?.length ?? 0) > 0 && (
                    <section>
                      <h2 className="mb-3 text-base font-semibold">
                        Ricevute del Coaching online
                      </h2>
                      <ReceiptList
                        receipts={student.onlineReceipts ?? []}
                        staff={{
                          studentId: id,
                          outstanding: coachingOutstanding(student),
                          kind: "coaching",
                        }}
                      />
                    </section>
                  )}
                <section>
                  <h2 className="mb-3 text-base font-semibold">
                    Storico pagamenti delle lezioni
                  </h2>
                  <PaymentHistoryList
                    rows={paymentHistory([student])}
                    showStudent={false}
                  />
                </section>
              </div>
            )}
            {tab === "notes" && (
              <div className="space-y-6">
                <form
                  className="space-y-4"
                  aria-busy={commentPending}
                  onSubmit={async (e) => {
                    e.preventDefault();
                    if (commentLock.current) return;
                    commentLock.current = true;
                    setCommentPending(true);
                    setCommentResult("");
                    try {
                      await run(async () => {
                        const text = note.trim();
                        if (!text || text.length > 5000)
                          throw new Error(
                            "Inserisci un commento tra 1 e 5000 caratteri.",
                          );
                        await addStudentComment(id, text);
                        commentList.current?.scrollTo({ top: 0 });
                        setNote("");
                        setCommentResult(
                          "Commento pubblicato e salvato nella cronologia.",
                        );
                      });
                    } finally {
                      commentLock.current = false;
                      setCommentPending(false);
                    }
                  }}
                >
                  <Field
                    label="Nuovo commento"
                    hint="Visibile solo agli amministratori. I commenti pubblicati non si possono modificare."
                  >
                    <textarea
                      className={control}
                      rows={3}
                      required
                      maxLength={5000}
                      value={note}
                      disabled={commentPending}
                      onChange={(e) => setNote(e.target.value)}
                    />
                  </Field>
                  <Button
                    type="submit"
                    disabled={commentPending || !note.trim()}
                  >
                    {commentPending ? "Pubblicazione…" : "Pubblica commento"}
                  </Button>
                  <p role="status" className="text-xs text-muted-foreground">
                    {commentResult}
                  </p>
                </form>
                <div>
                  <h3 className="mb-2 text-sm font-medium text-muted-foreground">
                    Più recenti
                  </h3>
                  {student.notes?.length ? (
                    <ol
                      ref={commentList}
                      aria-label="Commenti salvati"
                      tabIndex={0}
                      className="max-h-[32rem] divide-y overflow-y-auto overscroll-contain rounded-2xl border bg-card focus-visible:outline-2 focus-visible:outline-primary"
                      style={{ scrollbarGutter: "stable" }}
                    >
                      {student.notes
                        .toSorted(
                          (a, b) =>
                            Date.parse(b.createdAt) - Date.parse(a.createdAt) ||
                            b.id.localeCompare(a.id),
                        )
                        .map((n) => (
                          <li className="space-y-1.5 px-4 py-3.5" key={n.id}>
                            <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                              <p className="break-words text-sm font-medium">
                                {n.actorName || "Autore non disponibile"}
                              </p>
                              <time
                                className="text-xs text-muted-foreground"
                                dateTime={n.createdAt}
                              >
                                {timestamp(n.createdAt)}
                              </time>
                            </div>
                            <p className="whitespace-pre-wrap break-words text-sm leading-6">
                              {n.text}
                            </p>
                          </li>
                        ))}
                    </ol>
                  ) : (
                    <p className="rounded-xl border border-dashed px-4 py-6 text-center text-sm text-muted-foreground">
                      Nessun commento ancora presente.
                    </p>
                  )}
                </div>
              </div>
            )}
            {tab === "history" && (
              <div>
                <ol
                  aria-label="Attività della scheda"
                  tabIndex={0}
                  className="max-h-[40rem] divide-y overflow-y-auto empty:hidden overscroll-contain rounded-2xl border bg-card px-4 focus-visible:outline-2 focus-visible:outline-primary"
                >
                  {(student.history ?? [])
                    .toSorted(
                      (a, b) =>
                        Date.parse(b.createdAt) - Date.parse(a.createdAt) ||
                        b.id.localeCompare(a.id),
                    )
                    .map((h) => (
                      <li className="space-y-1 py-3.5" key={h.id}>
                        <p className="text-sm font-medium">{h.text}</p>
                        {h.details && h.details.length > 0 && (
                          <ul className="space-y-1 text-xs leading-6 text-muted-foreground">
                            {h.details.map((detail, index) => (
                              <li
                                className="whitespace-pre-wrap break-words"
                                key={index}
                              >
                                {detail}
                              </li>
                            ))}
                          </ul>
                        )}
                        <time
                          className="text-xs text-muted-foreground"
                          dateTime={h.createdAt}
                        >
                          {timestamp(h.createdAt)}
                          {` · ${h.actorName || "Autore non disponibile"}`}
                        </time>
                      </li>
                    ))}
                </ol>
                {!student.history?.length && (
                  <p className="rounded-xl border border-dashed px-4 py-6 text-center text-sm text-muted-foreground">
                    Nessuna modifica registrata.
                  </p>
                )}
              </div>
            )}
          </section>
        </div>
      </div>
    </>
  );
}
