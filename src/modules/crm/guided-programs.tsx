"use client";

import Link from "next/link";
import { useState } from "react";
import { FileUp, Folder, Plus } from "lucide-react";
import { PageHeading } from "@/components/page-heading";
import { Button } from "@/components/ui/button";
import { DatePicker } from "@/components/ui/date-time-picker";
import { SelectControl } from "@/components/ui/select-control";
import { ConfirmDialog } from "./confirm-dialog";
import { todayRome } from "./fitness-logic";
import type { PlanAssignment, WorkoutPlan } from "./fitness-model";
import { applyDraftPlan, type McpDraftInput } from "./mcp-plans";
import type { CrmState, CrmStudent } from "./model";
import {
  cycleEnd,
  formatDay,
  guidedCategories,
  guidedLabel,
  guidedLevels,
  guidedState,
  levelLabel,
  runningAssignments,
  type GuidedCategory,
  type GuidedLevel,
  type GuidedState,
} from "./plan-cycles";
import { PlanEditor } from "./plan-editor";
import { StatusChip } from "./plans-workspace";
import { updateCrm, useCan, useCrm, useHydrated } from "./store";
import { studentAccess } from "./tier-access";
import {
  Editor,
  EditorCancel,
  Field,
  FormError,
  LocalNotice,
  control,
} from "./ui";

/** Subscribers of a guided program, with their level and the block they need. */
export function guidedSubscribers(
  state: CrmState,
  category: GuidedCategory,
  today: string,
) {
  return state.students
    .filter((s) => !s.archived)
    .flatMap((student) => {
      const enrollment = student.guidedPrograms?.find(
        (g) => g.category === category,
      );
      if (!enrollment) return [];
      const track = (state.assignments ?? []).filter(
        (a) => a.studentId === student.id && a.guidedCategory === category,
      );
      const running = runningAssignments(track, today)[0];
      return [
        {
          student,
          enrollment,
          level: enrollment.level ?? ("base" as GuidedLevel),
          running,
          state: guidedState(
            state.plans,
            category,
            track,
            today,
            enrollment.startsOn,
          ),
        },
      ];
    })
    .toSorted((a, b) =>
      `${a.student.lastName} ${a.student.firstName}`.localeCompare(
        `${b.student.lastName} ${b.student.firstName}`,
        "it",
      ),
    );
}
type Subscriber = ReturnType<typeof guidedSubscribers>[number];
type Ready = Subscriber & {
  state: Extract<GuidedState, { state: "due" }> & { plan: WorkoutPlan };
};
const isReady = (s: Subscriber): s is Ready =>
  s.state.state === "due" && Boolean(s.state.plan);
const isWaiting = (s: Subscriber) => s.state.state === "due" && !s.state.plan;

/** One line on where a subscriber stands. */
export function guidedStateText(state: GuidedState, today: string) {
  const block = state.blockNumber ? `Blocco ${state.blockNumber}` : "Ciclo";
  if (state.state === "running")
    return `${block} in corso fino al ${formatDay(state.endsOn)}`;
  if (state.state === "planned")
    return `${block} già pronto: inizia il ${formatDay(state.startsOn)}`;
  if (!state.plan)
    return `In attesa del Blocco ${state.blockNumber}: non è ancora pubblicato`;
  if (state.dueOn === today)
    return `Da assegnare: Blocco ${state.blockNumber} da oggi`;
  return state.dueOn < today
    ? `Da assegnare: Blocco ${state.blockNumber} (il ciclo è iniziato il ${formatDay(state.dueOn)})`
    : `Da assegnare: Blocco ${state.blockNumber} dal ${formatDay(state.dueOn)}`;
}

/** Blocks of a program, in order; archived ones last. */
const programBlocks = (plans: WorkoutPlan[] | undefined, c: GuidedCategory) =>
  (plans ?? [])
    .filter((p) => p.guidedCategory === c)
    .toSorted(
      (a, b) =>
        Number(a.status === "archived") - Number(b.status === "archived") ||
        (a.blockNumber ?? 999) - (b.blockNumber ?? 999) ||
        a.title.localeCompare(b.title, "it"),
    );

/** The four guided programs, as folders. */
export function GuidedPrograms() {
  const state = useCrm();
  const hydrated = useHydrated();
  const today = todayRome();
  if (!hydrated)
    return (
      <p role="status" className="py-12 text-sm text-muted-foreground">
        Caricamento…
      </p>
    );
  return (
    <>
      <PageHeading
        title="Programmi guidati"
        description="Hyrox, Old School, Hybrid e Home Edition: blocchi da quattro settimane in sequenza. Ogni iscritto parte dal Blocco 1 e passa al successivo alla fine del suo ciclo, al livello che ha scelto."
      />
      <LocalNotice />
      <ul className="grid gap-4 sm:grid-cols-2">
        {guidedCategories.map((c) => {
          const published = programBlocks(state.plans, c.id).filter(
            (p) => p.status === "published",
          ).length;
          const subscribers = guidedSubscribers(state, c.id, today);
          const ready = subscribers.filter(isReady).length;
          const waiting = subscribers.filter(isWaiting).length;
          return (
            <li key={c.id}>
              <Link
                href={`/admin/programmi-guidati/${c.id}`}
                className="flex h-full items-start gap-4 rounded-2xl border bg-card p-5 transition-colors hover:bg-subtle"
              >
                <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-muted text-[var(--workspace-accent)]">
                  <Folder className="size-5" strokeWidth={1.75} aria-hidden />
                </span>
                <span className="min-w-0 space-y-1">
                  <span className="block text-base font-semibold">
                    {c.label}
                  </span>
                  <span className="block text-sm text-muted-foreground">
                    {published
                      ? `${published} ${published === 1 ? "blocco pubblicato" : "blocchi pubblicati"}`
                      : "Nessun blocco pubblicato"}
                  </span>
                  <span className="block text-xs text-muted-foreground tabular-nums">
                    {subscribers.length}{" "}
                    {subscribers.length === 1 ? "iscritto" : "iscritti"}
                    {ready ? ` · ${ready} da assegnare` : ""}
                    {waiting ? ` · ${waiting} in attesa` : ""}
                  </span>
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </>
  );
}

/** One guided program: its blocks and its subscribers. */
export function GuidedProgram({ category }: { category: GuidedCategory }) {
  const state = useCrm();
  const hydrated = useHydrated();
  const can = useCan();
  const today = todayRome();
  const [editing, setEditing] = useState<WorkoutPlan | "new" | null>(null),
    [importing, setImporting] = useState(false),
    [assigning, setAssigning] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [enrolling, setEnrolling] = useState(false),
    [leaving, setLeaving] = useState<CrmStudent | null>(null);
  if (!hydrated)
    return (
      <p role="status" className="py-12 text-sm text-muted-foreground">
        Caricamento…
      </p>
    );
  const label = guidedLabel(category);
  const canPlans = can("plans");
  const blocks = programBlocks(state.plans, category);
  const nextBlock = Math.max(0, ...blocks.map((b) => b.blockNumber ?? 0)) + 1;
  const subscribers = guidedSubscribers(state, category, today);
  const ready = subscribers.filter(
    (s): s is Ready =>
      isReady(s) && studentAccess(state, s.student).guided === true,
  );
  const waiting = subscribers.filter(isWaiting);
  const runningOn = (plan: WorkoutPlan) =>
    subscribers.filter((s) => s.running?.planId === plan.id).length;
  const assignNext = async () => {
    setBusy(true);
    setError("");
    try {
      await updateCrm((s) => {
        const items: PlanAssignment[] = ready.map(
          ({ student, level, state: due }) => {
            const from = s.plans?.find((p) => p.id === due.plan.id);
            if (!from || from.status !== "published")
              throw new Error("Un blocco è cambiato nel frattempo. Riprova.");
            return {
              id: crypto.randomUUID(),
              studentId: student.id,
              planId: from.id,
              month: due.dueOn.slice(0, 7),
              startsOn: due.dueOn,
              endsOn: cycleEnd(due.dueOn),
              guidedCategory: category,
              blockNumber: from.blockNumber!,
              level,
              createdAt: new Date().toISOString(),
              snapshot: structuredClone({
                title: from.title,
                description: from.description,
                sessions: from.sessions,
                ...(from.program ? { program: from.program } : {}),
                ...(from.intro ? { intro: from.intro } : {}),
                ...(from.weeks ? { weeks: from.weeks } : {}),
                ...(from.loadBasis ? { loadBasis: from.loadBasis } : {}),
              }),
            };
          },
        );
        return { ...s, assignments: [...(s.assignments ?? []), ...items] };
      });
      setAssigning(false);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const setEnrollment = (
    studentId: string,
    change: (
      list: NonNullable<CrmStudent["guidedPrograms"]>,
    ) => CrmStudent["guidedPrograms"],
  ) =>
    updateCrm((s) => ({
      ...s,
      students: s.students.map((x) =>
        x.id === studentId
          ? { ...x, guidedPrograms: change(x.guidedPrograms ?? []) }
          : x,
      ),
    }));
  return (
    <>
      <PageHeading
        title={label}
        description={
          <Link
            href="/admin/programmi-guidati"
            className="underline-offset-4 hover:underline"
          >
            Programmi guidati
          </Link>
        }
        action={
          canPlans && (
            <>
              <Button variant="outline" onClick={() => setImporting(true)}>
                <FileUp className="size-4" aria-hidden />
                Importa blocco
              </Button>
              <Button onClick={() => setEditing("new")}>
                <Plus className="size-4" aria-hidden />
                Nuovo blocco
              </Button>
            </>
          )
        }
      />
      <LocalNotice />
      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
        <section className="min-w-0 rounded-2xl border bg-card">
          <div className="border-b px-4 py-3">
            <h2 className="text-sm font-semibold">Blocchi</h2>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Quattro settimane ciascuno, in ordine. Il Blocco 1 contiene i
              test.
            </p>
          </div>
          {blocks.length ? (
            <ul className="divide-y">
              {blocks.map((p) => {
                const here = runningOn(p);
                return (
                  <li
                    key={p.id}
                    className="flex flex-wrap items-center justify-between gap-2 px-4 py-3"
                  >
                    <span className="min-w-0">
                      <Link
                        href={`/admin/piani/${encodeURIComponent(p.id)}`}
                        className="block text-sm font-medium underline-offset-4 hover:underline"
                      >
                        {p.blockNumber ? `Blocco ${p.blockNumber} · ` : ""}
                        {p.title || "Senza titolo"}
                      </Link>
                      <span className="block text-xs text-muted-foreground">
                        {p.sessions.length}{" "}
                        {p.sessions.length === 1 ? "sessione" : "sessioni"}
                        {here
                          ? ` · ${here} ${here === 1 ? "iscritto" : "iscritti"} in corso`
                          : ""}
                        {!p.blockNumber ? " · senza numero di blocco" : ""}
                      </span>
                    </span>
                    <span className="flex items-center gap-2">
                      <StatusChip status={p.status} />
                      {canPlans && p.status !== "archived" && (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => setEditing(p)}
                        >
                          Modifica
                        </Button>
                      )}
                    </span>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="px-4 py-6 text-center text-sm text-muted-foreground">
              Nessun blocco. Importa il Blocco 1 dal documento di Giorgio o
              crealo qui.
            </p>
          )}
        </section>
        <section className="min-w-0 rounded-2xl border bg-card">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3">
            <h2 className="text-sm font-semibold">
              Iscritti{" "}
              <span className="font-normal text-muted-foreground">
                ({subscribers.length})
              </span>
            </h2>
            {canPlans && (
              <span className="flex flex-wrap gap-2">
                <Button
                  size="sm"
                  disabled={!ready.length}
                  onClick={() => setAssigning(true)}
                >
                  Assegna il blocco successivo
                  {ready.length ? ` (${ready.length})` : ""}
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setEnrolling(true)}
                >
                  Iscrivi studente
                </Button>
              </span>
            )}
          </div>
          {waiting.length > 0 && (
            <p className="border-b bg-subtle px-4 py-2.5 text-xs">
              {waiting.length}{" "}
              {waiting.length === 1 ? "iscritto aspetta" : "iscritti aspettano"}{" "}
              un blocco non ancora pubblicato: preparalo e pubblicalo per
              assegnarlo.
            </p>
          )}
          {subscribers.length ? (
            <ul className="divide-y">
              {subscribers.map(({ student, enrollment, level, state: st }) => (
                <li
                  key={student.id}
                  className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm"
                >
                  <span className="min-w-0">
                    <Link
                      href={`/admin/studenti/${encodeURIComponent(student.id)}?tab=plans`}
                      className="block font-medium underline-offset-4 hover:underline"
                    >
                      {student.firstName} {student.lastName}
                    </Link>
                    <span
                      className={`block text-xs ${st.state === "due" ? "font-medium text-[var(--workspace-accent)]" : "text-muted-foreground"}`}
                    >
                      {guidedStateText(st, today)}
                    </span>
                    <span className="block text-xs text-muted-foreground">
                      Livello {levelLabel(level)} · iscritto dal{" "}
                      {formatDay(enrollment.startsOn)}
                    </span>
                  </span>
                  {canPlans && (
                    <span className="flex items-center gap-1">
                      <div className="w-32">
                        <SelectControl
                          aria-label={`Livello di ${student.firstName} ${student.lastName}, dal prossimo blocco`}
                          className={control}
                          value={level}
                          onChange={(e) => {
                            const next = e.target.value as GuidedLevel;
                            void setEnrollment(student.id, (list) =>
                              list.map((g) =>
                                g.category === category
                                  ? { ...g, level: next }
                                  : g,
                              ),
                            ).catch((err: Error) => setError(err.message));
                          }}
                        >
                          {guidedLevels.map((l) => (
                            <option key={l.id} value={l.id}>
                              {l.label}
                            </option>
                          ))}
                        </SelectControl>
                      </div>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setLeaving(student)}
                      >
                        Togli
                      </Button>
                    </span>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <p className="px-4 py-6 text-center text-sm text-muted-foreground">
              Nessuno studente segue {label}.
            </p>
          )}
          <FormError message={!assigning && !leaving ? error : ""} />
        </section>
      </div>
      {editing && (
        <PlanEditor
          plan={editing === "new" ? undefined : editing}
          owner={{ guidedCategory: category, blockNumber: nextBlock }}
          close={() => setEditing(null)}
        />
      )}
      {importing && (
        <ImportBlockDialog
          category={category}
          nextBlock={nextBlock}
          close={() => setImporting(false)}
        />
      )}
      {enrolling && (
        <EnrollDialog category={category} close={() => setEnrolling(false)} />
      )}
      <ConfirmDialog
        open={assigning}
        busy={busy}
        error={error}
        title="Assegnare il blocco successivo?"
        description={`Ogni iscritto riceve il suo blocco per quattro settimane, al suo livello: ${ready
          .map(
            ({ student, level, state: due }) =>
              `${student.firstName} ${student.lastName}, Blocco ${due.blockNumber} (${levelLabel(level)}) dal ${formatDay(due.dueOn)}`,
          )
          .join("; ")}.`}
        confirmLabel="Assegna"
        onCancel={() => {
          setAssigning(false);
          setError("");
        }}
        onConfirm={assignNext}
      />
      <ConfirmDialog
        open={Boolean(leaving)}
        error={error}
        title={`Togliere ${leaving?.firstName ?? ""} da ${label}?`}
        description="Non riceverà più nuovi blocchi. I cicli già assegnati restano visibili nella sua area. Puoi iscriverlo di nuovo quando vuoi: riparte dal blocco successivo."
        confirmLabel="Togli"
        onCancel={() => {
          setLeaving(null);
          setError("");
        }}
        onConfirm={async () => {
          if (!leaving) return;
          try {
            await setEnrollment(leaving.id, (list) =>
              list.filter((g) => g.category !== category),
            );
            setLeaving(null);
          } catch (e) {
            setError((e as Error).message);
          }
        }}
      />
    </>
  );
}

function EnrollDialog({
  category,
  close,
}: {
  category: GuidedCategory;
  close: () => void;
}) {
  const state = useCrm();
  const [student, setStudent] = useState(""),
    [startsOn, setStartsOn] = useState(todayRome()),
    [level, setLevel] = useState<GuidedLevel>("base"),
    [error, setError] = useState("");
  const options = state.students
    .filter(
      (s) =>
        !s.archived &&
        studentAccess(state, s).guided &&
        !s.guidedPrograms?.some((g) => g.category === category),
    )
    .toSorted((a, b) =>
      `${a.lastName} ${a.firstName}`.localeCompare(
        `${b.lastName} ${b.firstName}`,
        "it",
      ),
    );
  return (
    <Editor
      title={`Iscrivi a ${guidedLabel(category)}`}
      description="Lo studente parte dal Blocco 1 e passa al blocco successivo ogni quattro settimane da questa data. Serve un tier con i piani attivi."
      close={close}
    >
      <form
        className="crm-editor-form"
        onSubmit={async (e) => {
          e.preventDefault();
          try {
            if (!student) throw new Error("Seleziona uno studente.");
            await updateCrm((s) => ({
              ...s,
              students: s.students.map((x) =>
                x.id === student
                  ? {
                      ...x,
                      guidedPrograms: [
                        ...(x.guidedPrograms ?? []).filter(
                          (g) => g.category !== category,
                        ),
                        { category, startsOn, level },
                      ],
                    }
                  : x,
              ),
            }));
            close();
          } catch (e) {
            setError((e as Error).message);
          }
        }}
      >
        <Field label="Studente *">
          <SelectControl
            className={control}
            required
            value={student}
            onChange={(e) => setStudent(e.target.value)}
          >
            <option value="">Seleziona studente…</option>
            {options.map((s) => (
              <option key={s.id} value={s.id}>
                {s.firstName} {s.lastName}
              </option>
            ))}
          </SelectControl>
        </Field>
        <Field label="Iscritto dal *">
          <DatePicker required value={startsOn} onChange={setStartsOn} />
        </Field>
        <Field
          label="Livello *"
          hint="In dubbio scegli Base. Si può cambiare: vale dal blocco successivo."
        >
          <SelectControl
            className={control}
            required
            value={level}
            onChange={(e) => setLevel(e.target.value as GuidedLevel)}
          >
            {guidedLevels.map((l) => (
              <option key={l.id} value={l.id}>
                {l.label}
              </option>
            ))}
          </SelectControl>
        </Field>
        <FormError message={error} />
        <div className="crm-form-actions">
          <EditorCancel />
          <Button type="submit">Iscrivi</Button>
        </div>
      </form>
    </Editor>
  );
}

/** Creates a draft block from JSON in the connector format (see formato_piano). */
function ImportBlockDialog({
  category,
  nextBlock,
  close,
}: {
  category: GuidedCategory;
  nextBlock: number;
  close: () => void;
}) {
  const [text, setText] = useState(""),
    [block, setBlock] = useState(String(nextBlock)),
    [error, setError] = useState("");
  return (
    <Editor
      title={`Importa un blocco di ${guidedLabel(category)}`}
      description="Incolla il blocco in formato JSON, lo stesso del connettore Claude (formato_piano). Viene salvato come bozza: controllalo e pubblicalo dall'elenco."
      close={close}
      dirty={Boolean(text)}
    >
      <form
        className="crm-editor-form"
        onSubmit={async (e) => {
          e.preventDefault();
          try {
            let input: McpDraftInput;
            try {
              input = JSON.parse(text) as McpDraftInput;
            } catch {
              throw new Error("Il testo non è un JSON valido.");
            }
            if (
              !input ||
              typeof input !== "object" ||
              !Array.isArray(input.sessions)
            )
              throw new Error("Mancano le sessioni del blocco.");
            const number = Number(block);
            await updateCrm(
              (s) =>
                applyDraftPlan(
                  s,
                  {
                    ...input,
                    description: input.description ?? "",
                    modelloId: undefined,
                    destinatario: {
                      programmaGuidato: category,
                      blocco: number,
                    },
                  },
                  () => crypto.randomUUID(),
                ).state,
            );
            close();
          } catch (e) {
            setError((e as Error).message);
          }
        }}
      >
        <Field label="Numero del blocco *">
          <input
            className={control}
            type="number"
            min={1}
            max={99}
            required
            value={block}
            onChange={(e) => setBlock(e.target.value)}
          />
        </Field>
        <Field label="Blocco in JSON *">
          <textarea
            className={`${control} min-h-72 font-mono text-xs`}
            required
            spellCheck={false}
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
        </Field>
        <FormError message={error} />
        <div className="crm-form-actions">
          <EditorCancel />
          <Button type="submit">Importa come bozza</Button>
        </div>
      </form>
    </Editor>
  );
}
