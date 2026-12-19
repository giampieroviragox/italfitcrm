"use client";
import { studentTestResults } from "./progress-records";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  StudentCoachingCard,
  StudentHome,
  type StudentView,
} from "./student-home";
import { useState, useRef, useEffect, useCallback } from "react";
import {
  ArrowRight,
  Check,
  CircleUser,
  ClipboardList,
  KeyRound,
  LogOut,
} from "lucide-react";
import { DropdownMenu } from "radix-ui";
import { signOut } from "@/modules/auth/actions";
import { StudentShell, studentNavItems } from "./student-shell";
import { requestJson, RequestError } from "@/lib/request-json";
import { StudentCalendar } from "./student-calendar";
import { Button } from "@/components/ui/button";
import { FormError } from "./ui";
import { PlanSelect } from "./plan-select";
import { currentAssignment, guidedLabel } from "./plan-cycles";
import { StudentPlan } from "./student-plan";
import { StudentAccount, StudentAvatar } from "./student-account";
import type { WorkoutInput } from "./workout-progress";
import { todayRome } from "./fitness-logic";
import {
  parseStudentPortalData,
  type StudentPortalData,
} from "./student-portal-model";
import { bookedFromPacks } from "./lesson-accrual";
import { GuidedSubscriptionCard } from "./guided-subscription-card";
import { StudentPayments, paymentSubjects } from "./student-payments";
import { LessonWalletView } from "./lesson-wallet-view";
import { StudentProgress } from "./student-progress";
import { loggedSessions, type MaxCommand } from "./workout-log";
import type { ProgressCommand } from "./progress-records";
import {
  feedbackFor,
  feedbackIsOpen,
  pendingFeedback,
  type FeedbackCommand,
  type RaceCommand,
} from "./cycle-feedback";
import { FeedbackPrompt, FeedbackWizard } from "./cycle-feedback-view";
import { IntakeForm, IntakePrompt, IntakeSent } from "./intake-view";
import { intakeExpected, type IntakeCommand } from "./intake";
import type { PlanAssignment } from "./fitness-model";
import { ChatProvider } from "./chat-provider";
import { cn } from "@/lib/utils";
import { StudentChat, StudentChatButton } from "./student-chat";
const views: Record<string, StudentView> = {
  "/area-studente/piano": "piano",
  "/area-studente/programma-guidato": "programma",
  "/area-studente/progressi": "progressi",
  "/area-studente/prenotazioni": "prenotazioni",
  "/area-studente/profilo": "profilo",
  "/area-studente/chat": "chat",
  "/area-studente/pagamenti": "pagamenti",
  "/area-studente/questionario": "questionario",
};
export function StudentPortal({
  initial,
  chatUserId,
}: {
  initial: StudentPortalData;
  /** Auth user of the session, for the chat doorbell. */
  chatUserId?: string;
}) {
  return (
    <ChatProvider userId={chatUserId}>
      <StudentPortalContent initial={initial} />
    </ChatProvider>
  );
}
function StudentPortalContent({ initial }: { initial: StudentPortalData }) {
  const view = views[usePathname().replace(/\/$/, "")] ?? "home";
  const [data, setData] = useState(initial),
    [planId, setPlanId] = useState(""),
    [pending, setPending] = useState<string | null>(null),
    [refreshing, setRefreshing] = useState(false),
    [message, setMessage] = useState(""),
    [error, setError] = useState(""),
    [authRequired, setAuthRequired] = useState(false),
    [feedbackPlan, setFeedbackPlan] = useState<PlanAssignment | null>(null);
  const pendingRef = useRef(false);
  const refreshRef = useRef<Promise<void> | null>(null);
  const refresh = useCallback(() => {
    if (refreshRef.current) return refreshRef.current;
    if (pendingRef.current) return Promise.resolve();
    setRefreshing(true);
    const operation = requestJson("/api/prenotazioni")
      .then((next) => {
        setData(parseStudentPortalData(next));
        setError("");
        setAuthRequired(false);
      })
      .catch((e: Error) => {
        setAuthRequired(e instanceof RequestError && e.status === 401);
        setError(e.message);
      })
      .finally(() => {
        setRefreshing(false);
        refreshRef.current = null;
      });
    refreshRef.current = operation;
    return operation;
  }, []);
  useEffect(() => {
    const focus = () => {
      if (navigator.onLine) void refresh();
    };
    const visible = () => {
      if (document.visibilityState === "visible") focus();
    };
    window.addEventListener("focus", focus);
    window.addEventListener("online", focus);
    document.addEventListener("visibilitychange", visible);
    return () => {
      window.removeEventListener("focus", focus);
      window.removeEventListener("online", focus);
      document.removeEventListener("visibilitychange", visible);
    };
  }, [refresh]);
  // Coming back from Stripe: what was changed there shows at once.
  useEffect(() => {
    const url = new URL(window.location.href);
    if (!url.searchParams.has("stripe")) return;
    url.searchParams.delete("stripe");
    window.history.replaceState(null, "", url);
    void requestJson("/api/abbonamento/gestisci", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "refresh" }),
    })
      .catch(() => undefined)
      .then(refresh);
  }, [refresh]);
  const changeBooking = async (
    lessonId: string,
    cancelled: boolean,
    waitlist = false,
  ) => {
    if (pendingRef.current || refreshRef.current) return false;
    pendingRef.current = true;
    setPending(lessonId);
    setMessage("");
    setError("");
    try {
      const next = await requestJson("/api/prenotazioni", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          lessonId,
          cancelled,
          ...(waitlist ? { waitlist } : {}),
        }),
      });
      const before = data.lessons.find((l) => l.id === lessonId);
      const fresh = parseStudentPortalData(next);
      const after = fresh.lessons.find((l) => l.id === lessonId);
      setData(fresh);
      setAuthRequired(false);
      setMessage(
        cancelled && before?.waiting
          ? "Non sei più in lista d’attesa."
          : after?.waiting
            ? "Sei in lista d’attesa. Se si libera un posto entri da solo e ti arriva un’email."
            : cancelled
              ? "Prenotazione annullata. Il posto è di nuovo disponibile."
              : "Prenotazione confermata. Trovi la lezione in Le mie prenotazioni.",
      );
      return true;
    } catch (e) {
      setAuthRequired(e instanceof RequestError && e.status === 401);
      setError((e as Error).message);
      return false;
    } finally {
      setPending(null);
      pendingRef.current = false;
    }
  };
  /** Sends a student command; returns an error message or "". */
  const sendCommand = async (url: string, command: unknown) => {
    if (pendingRef.current || refreshRef.current)
      return "Attendi il salvataggio in corso e riprova.";
    pendingRef.current = true;
    try {
      const next = await requestJson(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ command }),
      });
      setData(parseStudentPortalData(next));
      setAuthRequired(false);
      return "";
    } catch (e) {
      setAuthRequired(e instanceof RequestError && e.status === 401);
      return (e as Error).message;
    } finally {
      pendingRef.current = false;
    }
  };
  const sendReceipt = async (form: FormData) => {
    if (pendingRef.current || refreshRef.current)
      return "Attendi il salvataggio in corso e riprova.";
    pendingRef.current = true;
    try {
      const next = await requestJson("/api/ricevute", {
        method: "POST",
        body: form,
      });
      setData(parseStudentPortalData(next));
      setAuthRequired(false);
      return "";
    } catch (e) {
      setAuthRequired(e instanceof RequestError && e.status === 401);
      return (e as Error).message;
    } finally {
      pendingRef.current = false;
    }
  };
  const savePhoto = async (photo: Blob | null) => {
    // Coming back from the photo picker focuses the window and starts a
    // refresh: wait for it instead of refusing the upload.
    if (refreshRef.current) await refreshRef.current;
    if (pendingRef.current || refreshRef.current)
      return "Attendi il salvataggio in corso e riprova.";
    pendingRef.current = true;
    try {
      let body: FormData | undefined;
      if (photo) {
        body = new FormData();
        body.set("file", new File([photo], "foto.jpg", { type: "image/jpeg" }));
      }
      const next = await requestJson("/api/profilo/foto", {
        method: photo ? "POST" : "DELETE",
        ...(body ? { body } : {}),
      });
      setData(parseStudentPortalData(next));
      setAuthRequired(false);
      return "";
    } catch (e) {
      setAuthRequired(e instanceof RequestError && e.status === 401);
      return (e as Error).message;
    } finally {
      pendingRef.current = false;
    }
  };
  const saveMax = (command: MaxCommand) =>
    sendCommand("/api/massimali", command);
  const saveProgress = (command: ProgressCommand) =>
    sendCommand("/api/progressi", command);
  const saveRace = (command: RaceCommand) => sendCommand("/api/gare", command);
  const saveFeedback = (command: FeedbackCommand) =>
    sendCommand("/api/questionario", command);
  const saveIntake = (command: IntakeCommand) =>
    sendCommand("/api/questionario-iniziale", command);
  /** Adds or removes a questionnaire photo; returns an error message or "". */
  const sendIntakePhoto = async (
    photo: { blob: Blob; width: number; height: number } | string,
  ) => {
    // Coming back from the photo picker starts a refresh: wait for it.
    if (refreshRef.current) await refreshRef.current;
    if (pendingRef.current || refreshRef.current)
      return "Attendi il salvataggio in corso e riprova.";
    pendingRef.current = true;
    try {
      let next: unknown;
      if (typeof photo === "string")
        next = await requestJson(
          `/api/questionario-iniziale/foto?id=${encodeURIComponent(photo)}`,
          { method: "DELETE" },
        );
      else {
        const body = new FormData();
        const ext = photo.blob.type === "image/webp" ? "webp" : "jpg";
        body.set(
          "file",
          new File([photo.blob], `foto.${ext}`, { type: photo.blob.type }),
        );
        body.set("width", String(photo.width));
        body.set("height", String(photo.height));
        next = await requestJson("/api/questionario-iniziale/foto", {
          method: "POST",
          body,
        });
      }
      setData(parseStudentPortalData(next));
      setAuthRequired(false);
      return "";
    } catch (e) {
      setAuthRequired(e instanceof RequestError && e.status === 401);
      return (e as Error).message;
    } finally {
      pendingRef.current = false;
    }
  };
  // All in order: the workouts come first, the subscription below them.
  const subscribed = data.guidedSubscription?.phase === "active";
  const intakeDue =
    intakeExpected(data.services) && data.intake?.status !== "submitted";
  const today = todayRome();
  const feedbackDue = data.services.plans
    ? pendingFeedback(
        { cycleFeedback: data.cycleFeedback },
        data.assignments,
        data.workoutEntries ?? [],
        today,
      )
    : undefined;
  const saveWorkout = async (input: WorkoutInput) => {
    if (pendingRef.current || refreshRef.current) return false;
    pendingRef.current = true;
    setError("");
    try {
      const next = await requestJson("/api/allenamenti", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      });
      setData(parseStudentPortalData(next));
      setAuthRequired(false);
      return true;
    } catch (e) {
      setAuthRequired(e instanceof RequestError && e.status === 401);
      setError((e as Error).message);
      return false;
    } finally {
      pendingRef.current = false;
    }
  };
  // Coaching online plans and guided program blocks live on separate pages:
  // each shows the chosen cycle, else the one running today.
  const personal = data.assignments.filter((a) => !a.guidedCategory);
  const guided = data.assignments.filter((a) => a.guidedCategory);
  const pick = (list: PlanAssignment[]) =>
    list.find((a) => a.id === planId) ?? currentAssignment(list, todayRome());
  const personalPlan = pick(personal);
  const guidedPlan = pick(guided);
  const shownList = view === "programma" ? guided : personal;
  const assignment = view === "programma" ? guidedPlan : personalPlan;
  const titles = {
    home: `Ciao, ${data.student.firstName}`,
    piano: "Coaching online",
    programma: "Programma guidato",
    progressi: "I miei progressi",
    prenotazioni: "Allenamento in sede",
    profilo: "Il mio profilo",
    chat: "Chat con il coach",
    pagamenti: "Pagamenti",
    questionario: "Questionario iniziale",
  };
  const history = loggedSessions(data.assignments, data.workoutEntries ?? []);
  const exerciseNames = [
    ...new Set(
      data.assignments.flatMap((a) =>
        a.snapshot.sessions
          .filter((s) => s.kind !== "run")
          .flatMap((s) => s.exercises.map((e) => e.name.trim())),
      ),
    ),
  ].toSorted((a, b) => a.localeCompare(b, "it"));
  return (
    <StudentShell
      view={view}
      items={studentNavItems(
        data.services,
        Boolean(data.lessonWallet) ||
          data.lessons.some((lesson) => lesson.enrolled),
        paymentSubjects(data).length > 0 || Boolean(data.guidedSubscription),
      )}
      actions={
        <div className="flex items-center gap-2">
          <StudentChatButton active={view === "chat"} />
          <StudentAccountMenu
            student={data.student}
            intake={intakeExpected(data.services)}
          />
        </div>
      }
    >
      <header
        className={cn(
          "mb-5 flex flex-wrap items-center justify-between gap-3 sm:mb-6",
          // The chat has its own header with the coach.
          view === "chat" && "hidden",
        )}
      >
        <div className="min-w-0">
          {view === "home" && (
            <p className="mb-1.5 text-sm text-muted-foreground first-letter:uppercase">
              {new Intl.DateTimeFormat("it-IT", {
                dateStyle: "full",
                timeZone: "Europe/Rome",
              }).format(new Date())}
            </p>
          )}
          <h1 className="text-[1.875rem] leading-tight font-bold tracking-[-0.055em] sm:text-[2.75rem]">
            {titles[view]}
          </h1>
        </div>
        {(view === "piano" || view === "programma") &&
          data.services.plans &&
          assignment &&
          shownList.length > 1 && (
            <div className="w-56 max-w-full sm:w-72">
              <PlanSelect
                value={assignment.id}
                assignments={shownList}
                onChange={setPlanId}
                aria-label="Piano da visualizzare"
                student
              />
            </div>
          )}
      </header>
      {view === "home" && intakeDue && (
        <IntakePrompt intake={data.intake} href="/area-studente/questionario" />
      )}
      {view === "questionario" &&
        (data.intake?.status === "submitted" ? (
          <IntakeSent intake={data.intake} studentId={data.student.id} />
        ) : (
          <IntakeForm
            studentId={data.student.id}
            intake={data.intake}
            today={today}
            onSave={saveIntake}
            onAddPhoto={sendIntakePhoto}
            onRemovePhoto={sendIntakePhoto}
          />
        ))}
      {view === "home" && feedbackDue && (
        <div>
          <FeedbackPrompt
            assignment={feedbackDue}
            onOpen={() => setFeedbackPlan(feedbackDue)}
          />
        </div>
      )}
      {view === "home" && (
        <StudentHome
          services={data.services}
          planTitle={personalPlan?.snapshot.title}
          guidedTitle={
            guidedPlan?.guidedCategory
              ? `${guidedLabel(guidedPlan.guidedCategory)}${guidedPlan.blockNumber ? ` · Blocco ${guidedPlan.blockNumber}` : ""}`
              : undefined
          }
        />
      )}
      {view === "home" && data.coaching && (
        <StudentCoachingCard
          coaching={data.coaching}
          today={todayRome()}
          outstanding={data.coachingOutstanding ?? 0}
        />
      )}
      {message && (
        <p
          role="status"
          className="mb-5 flex items-start gap-2 rounded-[10px] bg-emerald-500/10 px-3 py-2.5 text-[13px] text-emerald-900 dark:text-emerald-300"
        >
          <Check className="mt-0.5 size-4 shrink-0" />
          {message}
        </p>
      )}
      <FormError message={error} />
      {authRequired && (
        <Button asChild className="mt-3 mb-5">
          <Link href="/login">Accedi di nuovo</Link>
        </Button>
      )}
      {view === "chat" && (
        <StudentChat studentId={data.student.id} coach={data.coach} />
      )}
      {view === "prenotazioni" &&
        (data.services.lessons || data.lessons.length > 0) && (
          <StudentCalendar
            data={data}
            pending={pending}
            refreshing={refreshing}
            error={error}
            refresh={() => void refresh()}
            onChange={changeBooking}
          />
        )}
      {view === "prenotazioni" &&
        (data.lessonWallet || data.services.lessons) && (
          <div className="mt-8">
            <LessonWalletView
              wallet={data.lessonWallet}
              booked={bookedFromPacks(
                data.lessons.flatMap((l) =>
                  l.enrolled && l.charge ? [l.charge] : [],
                ),
              )}
            />
          </div>
        )}
      {data.guidedSubscription &&
        (view === "pagamenti" || (view === "programma" && !subscribed)) && (
          <GuidedSubscriptionCard
            subscription={data.guidedSubscription}
            payments={view === "pagamenti"}
          />
        )}
      {view === "home" && data.guidedSubscription?.phase === "past_due" && (
        <div className="mt-3">
          <GuidedSubscriptionCard subscription={data.guidedSubscription} />
        </div>
      )}
      {view === "pagamenti" && paymentSubjects(data).length > 0 && (
        <StudentPayments data={data} onSubmit={sendReceipt} />
      )}
      {((view === "piano" && (data.services.coaching ?? data.services.plans)) ||
        (view === "programma" &&
          (data.services.guided ?? data.services.plans))) && (
        <>
          {assignment &&
            !feedbackFor({ cycleFeedback: data.cycleFeedback }, assignment) &&
            feedbackIsOpen(assignment, data.workoutEntries ?? [], today) && (
              <FeedbackPrompt
                assignment={assignment}
                onOpen={() => setFeedbackPlan(assignment)}
              />
            )}
          {assignment ? (
            <StudentPlan
              key={assignment.id + assignment.createdAt}
              assignment={assignment}
              entries={data.workoutEntries}
              coach={data.coach}
              history={history}
              maxes={data.maxes}
              testResults={studentTestResults(data)}
              place={
                data.packagePlaces?.[assignment.id]
                  ? `Programma ${data.packagePlaces[assignment.id]!.number} di ${data.packagePlaces[assignment.id]!.total}`
                  : undefined
              }
              onSave={saveWorkout}
            />
          ) : view === "programma" &&
            data.guidedSubscription &&
            (!data.guidedSubscription.open ||
              data.guidedSubscription.phase === "ended") ? null : (
            <p className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">
              {view === "programma" && data.guidedSubscription
                ? "Il tuo blocco è in arrivo: lo trovi qui appena il team lo pubblica."
                : view === "programma"
                  ? "Nessun programma guidato. Quando ti iscrivi a Hyrox, Old School, Hybrid o Home Edition, qui trovi il blocco in corso."
                  : "Nessun piano ancora. Il team ti assegnerà il piano del tuo percorso."}
            </p>
          )}
        </>
      )}
      {view === "programma" && subscribed && data.guidedSubscription && (
        <div className="mt-8">
          <GuidedSubscriptionCard subscription={data.guidedSubscription} />
        </div>
      )}
      {view === "progressi" && data.services.plans && (
        <StudentProgress
          data={data}
          history={history}
          exerciseNames={exerciseNames}
          today={today}
          onRace={saveRace}
          onMax={saveMax}
          onProgress={saveProgress}
        />
      )}
      {feedbackPlan && (
        <FeedbackWizard
          key={feedbackPlan.id}
          assignment={feedbackPlan}
          races={data.races ?? []}
          today={today}
          existing={feedbackFor(
            { cycleFeedback: data.cycleFeedback },
            feedbackPlan,
          )}
          onSubmit={saveFeedback}
          close={() => setFeedbackPlan(null)}
        />
      )}
      {view === "profilo" && (
        <StudentAccount
          student={data.student}
          onPhoto={savePhoto}
          onBirthDate={async (birthDate) => {
            if (refreshRef.current) await refreshRef.current;
            return sendCommand("/api/profilo", { birthDate });
          }}
        />
      )}
      {view === "profilo" && intakeExpected(data.services) && (
        <Link
          href="/area-studente/questionario"
          className="mt-5 flex items-center justify-between gap-3 rounded-2xl border bg-card p-4 transition-colors hover:bg-muted"
        >
          <span>
            <span className="block font-semibold">Questionario iniziale</span>
            <span className="block text-sm text-muted-foreground">
              {data.intake?.status === "submitted"
                ? "Inviato: rivedi le tue risposte"
                : data.intake
                  ? "Bozza salvata: completalo e invialo al coach"
                  : "Da compilare"}
            </span>
          </span>
          <ArrowRight className="size-4 shrink-0" aria-hidden />
        </Link>
      )}
      {view !== "home" &&
        ((view === "progressi" && !data.services.plans) ||
          (view === "piano" &&
            !(data.services.coaching ?? data.services.plans)) ||
          (view === "programma" &&
            !(data.services.guided ?? data.services.plans)) ||
          (view === "pagamenti" &&
            !paymentSubjects(data).length &&
            !data.guidedSubscription) ||
          (view === "prenotazioni" &&
            !data.services.lessons &&
            !data.lessons.length &&
            !data.lessonWallet)) && (
          <p className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">
            Il team non ha ancora abilitato questo servizio per il tuo percorso.
          </p>
        )}
    </StudentShell>
  );
}
function StudentAccountMenu({
  student,
  intake,
}: {
  student: StudentPortalData["student"];
  /** The student fills the initial questionnaire: link to it (or to the answers). */
  intake: boolean;
}) {
  const [leaving, setLeaving] = useState(false);
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>
        <button
          type="button"
          aria-label="Menu account"
          className="flex size-11 items-center justify-center overflow-hidden rounded-full border border-input bg-card text-xs font-bold text-[var(--workspace-accent)] transition-colors hover:bg-muted"
        >
          <StudentAvatar student={student} className="size-full" />
        </button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align="end"
          sideOffset={8}
          className="student-area z-50 w-60 rounded-xl border bg-card p-1 text-sm shadow-[0_4px_24px_rgba(0,0,0,0.08)] data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95"
        >
          <div className="m-1 mb-1.5 rounded-[10px] border px-3 py-2.5">
            <p className="truncate font-medium">
              {student.firstName} {student.lastName}
            </p>
            <p className="text-xs text-muted-foreground">Area studente</p>
          </div>
          <DropdownMenu.Item asChild>
            <Link
              href="/area-studente/profilo"
              className="flex h-9 items-center gap-2.5 rounded-lg px-2.5 outline-none focus:bg-muted"
            >
              <CircleUser className="size-4 text-muted-foreground" />
              Il mio profilo
            </Link>
          </DropdownMenu.Item>
          {intake && (
            <DropdownMenu.Item asChild>
              <Link
                href="/area-studente/questionario"
                className="flex h-9 items-center gap-2.5 rounded-lg px-2.5 outline-none focus:bg-muted"
              >
                <ClipboardList className="size-4 text-muted-foreground" />
                Questionario iniziale
              </Link>
            </DropdownMenu.Item>
          )}
          <DropdownMenu.Item asChild>
            <Link
              href="/imposta-password"
              className="flex h-9 items-center gap-2.5 rounded-lg px-2.5 outline-none focus:bg-muted"
            >
              <KeyRound className="size-4 text-muted-foreground" />
              Cambia password
            </Link>
          </DropdownMenu.Item>
          <DropdownMenu.Separator className="my-1 h-px bg-border" />
          {/* A form inside the menu is removed when it closes, before it submits:
              the server action runs from the item itself instead. */}
          <DropdownMenu.Item
            disabled={leaving}
            className="flex h-9 w-full cursor-pointer items-center gap-2.5 rounded-lg px-2.5 outline-none focus:bg-muted data-[disabled]:opacity-60"
            onSelect={(event) => {
              event.preventDefault();
              setLeaving(true);
              void signOut().catch(() => setLeaving(false));
            }}
          >
            <LogOut className="size-4 text-muted-foreground" />
            {leaving ? "Uscita…" : "Esci"}
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
