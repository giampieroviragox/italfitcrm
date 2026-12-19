"use client";
import { DatePicker } from "@/components/ui/date-time-picker";
import { studentAccess } from "./tier-access";
import { SelectControl } from "@/components/ui/select-control";
import { useState } from "react";
import { ChevronDown, Dumbbell, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Editor, EditorCancel, Field, control, FormError } from "./ui";
import { useCan, useCrm, updateCrm } from "./store";
import { ExerciseNameSuggestions } from "./exercise-media-view";
import type {
  WorkoutPlan,
  WorkoutExercise,
  WorkoutSession,
  PlanAssignment,
} from "./fitness-model";
import { todayRome, validateSessions } from "./fitness-logic";
import { currentSubscription, defaultPlanCoachId } from "./online-coaching";
import { nextPersonalStart, publishPersonalPlan } from "./personal-plans";
import type { CrmStudent } from "./model";
import {
  activePlans,
  assignmentPeriod,
  cycleEnd,
  formatDay,
  guidedLabel,
  nextCycleStart,
  periodLabel,
  periodsOverlap,
} from "./plan-cycles";
const exercise = (): WorkoutExercise => ({
  id: crypto.randomUUID(),
  name: "",
  sets: 3,
  reps: "8–10",
  restSeconds: 90,
  notes: "",
  videoUrl: "",
});
const session = (): WorkoutSession => ({
  id: crypto.randomUUID(),
  name: "Sessione A",
  exercises: [exercise()],
});
export function PlanEditor({
  plan,
  owner,
  close,
  saved,
}: {
  plan?: WorkoutPlan;
  /** Where a new plan belongs: a client or a guided program. */
  owner?: Pick<WorkoutPlan, "studentId" | "guidedCategory" | "blockNumber">;
  close: () => void;
  saved?: (id: string) => void;
}) {
  const [draft, setDraft] = useState<WorkoutPlan>(() =>
    plan
      ? structuredClone(plan)
      : {
          id: crypto.randomUUID(),
          title: "",
          description: "",
          status: "draft",
          sessions: [session()],
          ...(owner?.studentId ? { studentId: owner.studentId } : {}),
          ...(owner?.guidedCategory
            ? {
                guidedCategory: owner.guidedCategory,
                ...(owner.blockNumber
                  ? { blockNumber: owner.blockNumber }
                  : {}),
              }
            : {}),
        },
  );
  const [original] = useState(JSON.stringify(plan)),
    [baseline] = useState(JSON.stringify(draft)),
    [error, setError] = useState("");
  // A client's plan is theirs: publishing puts it on their next cycle.
  const state = useCrm();
  const today = todayRome();
  const client = draft.studentId
    ? state.students.find((s) => s.id === draft.studentId)
    : undefined;
  const clientName = client
    ? `${client.firstName} ${client.lastName}`.trim()
    : "";
  const cycles = (state.assignments ?? []).filter((a) => a.planId === draft.id);
  const [startChoice, setStartChoice] = useState<string | null>(null);
  const startsOn =
    startChoice ??
    (draft.studentId
      ? nextPersonalStart(state, draft.studentId, today)
      : today);
  const [sessionId, setSessionId] = useState("");
  const active =
    draft.sessions.find((s) => s.id === sessionId) ?? draft.sessions[0];
  const activeIndex = draft.sessions.findIndex((s) => s.id === active?.id);
  const addSession = () => {
    const next = {
      ...session(),
      name: `Sessione ${draft.sessions.length + 1}`,
    };
    setDraft((d) => ({ ...d, sessions: [...d.sessions, next] }));
    setSessionId(next.id);
    setError("");
  };
  const setSession = (id: string, patch: Partial<WorkoutSession>) =>
    setDraft((d) => ({
      ...d,
      sessions: d.sessions.map((s) => (s.id === id ? { ...s, ...patch } : s)),
    }));
  const setExercise = (
    sessionId: string,
    phase: "warmup" | "exercises",
    id: string,
    patch: Partial<WorkoutExercise>,
  ) =>
    setDraft((d) => ({
      ...d,
      sessions: d.sessions.map((s) =>
        s.id === sessionId
          ? {
              ...s,
              [phase]: (s[phase] ?? []).map((e) =>
                e.id === id ? { ...e, ...patch } : e,
              ),
            }
          : s,
      ),
    }));
  return (
    <Editor
      title={plan ? "Modifica piano" : "Nuovo piano"}
      description={
        client
          ? `Piano di ${clientName}: quando lo pubblichi lo trova nel suo prossimo ciclo di 4 settimane.`
          : plan
            ? "Le assegnazioni già esistenti conservano la loro copia."
            : "Imposta il piano e organizza le sessioni di allenamento."
      }
      wide
      dirty={JSON.stringify(draft) !== baseline}
      close={close}
    >
      <form
        className="crm-editor-form gap-4! [--border-focus:var(--border-hover)]"
        onSubmit={async (e) => {
          e.preventDefault();
          for (const [index, item] of draft.sessions.entries()) {
            try {
              validateSessions({ status: draft.status, sessions: [item] });
            } catch (issue) {
              setSessionId(item.id);
              setError(`Sessione ${index + 1}: ${(issue as Error).message}`);
              return;
            }
          }
          try {
            await updateCrm((s) => {
              if (
                plan &&
                JSON.stringify(s.plans?.find((p) => p.id === plan.id)) !==
                  original
              )
                throw new Error(
                  "Il piano è stato modificato altrove. Riapri il form.",
                );
              const next: WorkoutPlan = {
                ...draft,
                title: draft.title.trim(),
                description: draft.description.trim(),
                // A newly published version becomes the current one.
                ...(draft.status === "published" && plan?.status !== "published"
                  ? { publishedAt: new Date().toISOString() }
                  : {}),
              };
              const withPlan = {
                ...s,
                plans: plan
                  ? (s.plans ?? []).map((p) => (p.id === next.id ? next : p))
                  : [next, ...(s.plans ?? [])],
              };
              return publishPersonalPlan(withPlan, next, startsOn, todayRome());
            });
            saved?.(draft.id);
            close();
          } catch (e) {
            setError((e as Error).message);
          }
        }}
      >
        <div className="grid grid-cols-[minmax(0,1fr)_7rem] gap-3 sm:grid-cols-[minmax(0,1fr)_12rem]">
          <Field label="Nome piano *">
            <input
              className={control}
              required
              maxLength={100}
              value={draft.title}
              onChange={(e) => setDraft({ ...draft, title: e.target.value })}
              placeholder="Es. Forza · 3 giorni"
            />
          </Field>
          <Field label="Stato">
            <SelectControl
              className={control}
              value={draft.status}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  status: e.target.value as WorkoutPlan["status"],
                })
              }
            >
              <option value="draft">Bozza</option>
              <option value="published">
                {client ? "Pubblicato · lo vede il cliente" : "Pubblicato"}
              </option>
              {plan?.status === "archived" && (
                <option value="archived">Archiviato</option>
              )}
            </SelectControl>
          </Field>
        </div>
        {client &&
          (cycles.length ? (
            <p className="rounded-xl bg-muted px-4 py-3 text-sm" role="status">
              {clientName} lo ha nel ciclo{" "}
              {cycles.map((a) => periodLabel(a)).join(", ")}.{" "}
              {draft.status === "published"
                ? "Salvando, vede subito le modifiche."
                : "Torna pubblicato per mostrarglielo di nuovo."}
            </p>
          ) : draft.status === "published" ? (
            <Field
              label="Inizio del ciclo *"
              hint={`${clientName} lo trova dal ${formatDay(startsOn)} al ${formatDay(cycleEnd(startsOn))} (4 settimane). Proposto il giorno dopo la fine del ciclo in corso.`}
            >
              <DatePicker
                required
                value={startsOn}
                onChange={(v) => setStartChoice(v)}
              />
            </Field>
          ) : (
            <p className="text-sm text-muted-foreground">
              Bozza: {clientName} non la vede. Scegli «Pubblicato» per dargliela
              nel prossimo ciclo.
            </p>
          ))}
        <details
          open={Boolean(plan?.description) || undefined}
          className="rounded-xl border bg-card px-4 py-3"
        >
          <summary className="cursor-pointer text-sm font-semibold">
            Descrizione del piano
          </summary>
          <div className="mt-3">
            <Field label="Descrizione e obiettivo">
              <textarea
                className={control}
                rows={3}
                value={draft.description}
                onChange={(e) =>
                  setDraft({ ...draft, description: e.target.value })
                }
              />
            </Field>
          </div>
        </details>
        {draft.guidedCategory ? (
          <GuidedBlockFields draft={draft} setDraft={setDraft} />
        ) : (
          <details className="rounded-xl border bg-card px-4 py-3">
            <summary className="cursor-pointer text-sm font-semibold">
              Carichi dalle percentuali
            </summary>
            <p className="mt-2 text-xs leading-5 text-muted-foreground">
              Lo studente vede i kg accanto alle percentuali (es. «6 @ 70%»),
              calcolati dal suo massimale dell’esercizio o di quello indicato in
              «Percentuali riferite a». Senza base si usa l’1RM.
            </p>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <LoadBasisFields draft={draft} setDraft={setDraft} />
            </div>
          </details>
        )}
        {draft.program && (
          <details className="rounded-xl border bg-card px-4 py-3">
            <summary className="cursor-pointer text-sm font-semibold">
              Dettagli del programma
            </summary>
            <div className="mt-4 space-y-4">
              <Field label="Obiettivo">
                <input
                  className={control}
                  value={draft.program.goal}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      program: { ...draft.program!, goal: e.target.value },
                    })
                  }
                />
              </Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Inizio originale">
                  <DatePicker
                    required
                    value={draft.program.startsOn}
                    onChange={(v) =>
                      setDraft({
                        ...draft,
                        program: { ...draft.program!, startsOn: v },
                      })
                    }
                  />
                </Field>
                <Field label="Fine originale">
                  <DatePicker
                    required
                    value={draft.program.endsOn}
                    onChange={(v) =>
                      setDraft({
                        ...draft,
                        program: { ...draft.program!, endsOn: v },
                      })
                    }
                  />
                </Field>
              </div>
              <Field label="Indicazioni per il blocco">
                <textarea
                  className={control}
                  rows={5}
                  value={draft.program.guidance}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      program: { ...draft.program!, guidance: e.target.value },
                    })
                  }
                />
              </Field>
              {draft.program.paceZones.map((zone, index) => (
                <div key={index} className="grid grid-cols-2 gap-3">
                  <Field label="Zona">
                    <input
                      className={control}
                      value={zone.name}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          program: {
                            ...draft.program!,
                            paceZones: draft.program!.paceZones.map((z, i) =>
                              i === index ? { ...z, name: e.target.value } : z,
                            ),
                          },
                        })
                      }
                    />
                  </Field>
                  <Field label="Passo">
                    <input
                      className={control}
                      value={zone.pace}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          program: {
                            ...draft.program!,
                            paceZones: draft.program!.paceZones.map((z, i) =>
                              i === index ? { ...z, pace: e.target.value } : z,
                            ),
                          },
                        })
                      }
                    />
                  </Field>
                </div>
              ))}
            </div>
          </details>
        )}
        <div className="mt-2 grid min-w-0 gap-4 md:grid-cols-[minmax(0,26%)_minmax(0,1fr)]">
          <section
            aria-label="Sessioni del piano"
            className="min-w-0 rounded-xl border bg-card p-3 md:self-start"
          >
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold">
                Sessioni{" "}
                <span className="ml-0.5 text-xs font-normal text-muted-foreground">
                  {draft.sessions.length}
                </span>
              </h3>
              <Button
                type="button"
                variant="outline"
                size="sm"
                aria-label="Aggiungi sessione"
                disabled={draft.sessions.length >= 52}
                onClick={addSession}
              >
                <Plus /> Aggiungi
              </Button>
            </div>
            <div className="flex gap-1 overflow-auto p-1 md:max-h-72 md:flex-col">
              {draft.sessions.map((item, index) => (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={item.id === active?.id}
                  onClick={() => {
                    setSessionId(item.id);
                    setError("");
                  }}
                  className="flex min-h-11 min-w-28 shrink-0 items-center gap-2.5 rounded-lg px-2 text-left transition-colors hover:bg-muted aria-pressed:bg-muted md:w-full md:min-w-0"
                >
                  <span className="grid size-7 shrink-0 place-items-center rounded-md border bg-card text-xs font-semibold tabular-nums">
                    {index + 1}
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-semibold">
                      {item.name || "Senza nome"}
                    </span>
                    <span className="block truncate text-xs text-muted-foreground">
                      Sett. {item.week ?? 1}
                      {item.day ? ` · ${item.day}` : ""}
                    </span>
                  </span>
                </button>
              ))}
            </div>
          </section>
          {active ? (
            <section
              key={active.id}
              aria-label={`Modifica sessione ${activeIndex + 1}`}
              className="min-w-0 space-y-4 rounded-2xl border bg-card p-4 sm:p-5"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex min-w-0 items-center gap-3">
                  <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-muted">
                    <Dumbbell className="size-4" aria-hidden />
                  </span>
                  <div>
                    <h3 className="text-lg leading-tight font-semibold tracking-tight">
                      Sessione {activeIndex + 1}
                    </h3>
                    <p className="text-xs text-muted-foreground">
                      {active.exercises.length}{" "}
                      {active.exercises.length === 1 ? "esercizio" : "esercizi"}
                    </p>
                  </div>
                </div>
                <Button
                  variant="ghost"
                  size="icon"
                  type="button"
                  aria-label={`Rimuovi sessione ${activeIndex + 1}`}
                  onClick={() =>
                    setDraft({
                      ...draft,
                      sessions: draft.sessions.filter(
                        (x) => x.id !== active.id,
                      ),
                    })
                  }
                >
                  <Trash2 className="size-4" />
                </Button>
              </div>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-[minmax(0,1.5fr)_5rem_minmax(0,1fr)_minmax(0,1fr)]">
                <div className="col-span-2 sm:col-span-1">
                  <Field label="Nome sessione">
                    <input
                      className={control}
                      value={active.name}
                      onChange={(e) =>
                        setSession(active.id, { name: e.target.value })
                      }
                    />
                  </Field>
                </div>
                <Field label="Settimana">
                  <input
                    className={control}
                    type="number"
                    min={1}
                    max={52}
                    value={active.week ?? 1}
                    onChange={(e) =>
                      setSession(active.id, { week: Number(e.target.value) })
                    }
                  />
                </Field>
                <Field label="Giorno">
                  <input
                    className={control}
                    value={active.day ?? ""}
                    placeholder="Es. Lunedì"
                    onChange={(e) =>
                      setSession(active.id, { day: e.target.value })
                    }
                  />
                </Field>
                <Field label="Tipo di allenamento">
                  <SelectControl
                    className={control}
                    value={active.kind ?? "strength"}
                    onChange={(e) =>
                      setSession(active.id, {
                        kind: e.target.value as "strength" | "run",
                      })
                    }
                  >
                    <option value="strength">Forza</option>
                    <option value="run">Corsa</option>
                  </SelectControl>
                </Field>
              </div>
              <div className="flex flex-wrap items-end gap-3">
                <label className="flex min-h-10 items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    className="size-4"
                    checked={Boolean(active.optional)}
                    onChange={(e) =>
                      setSession(active.id, {
                        optional: e.target.checked || undefined,
                      })
                    }
                  />
                  Sessione opzionale
                </label>
                <div className="w-44">
                  <Field label="Durata">
                    <input
                      className={control}
                      value={active.duration ?? ""}
                      placeholder="Es. 60–75 min"
                      onChange={(e) =>
                        setSession(active.id, {
                          duration: e.target.value || undefined,
                        })
                      }
                    />
                  </Field>
                </div>
              </div>
              <details className="rounded-xl border bg-background px-4 py-3">
                <summary className="cursor-pointer text-sm font-medium">
                  Indicazioni della sessione
                </summary>
                <div className="mt-4 space-y-3">
                  <Field label="Indicazioni per il Warm up">
                    <textarea
                      className={control}
                      rows={4}
                      value={active.preparation ?? ""}
                      onChange={(e) =>
                        setSession(active.id, { preparation: e.target.value })
                      }
                    />
                  </Field>
                  <Field label="Indicazioni e progressione">
                    <textarea
                      className={control}
                      rows={3}
                      value={active.guidance ?? ""}
                      onChange={(e) =>
                        setSession(active.id, { guidance: e.target.value })
                      }
                    />
                  </Field>
                  <Field label="Defaticamento">
                    <textarea
                      className={control}
                      rows={3}
                      value={active.cooldown ?? ""}
                      onChange={(e) =>
                        setSession(active.id, { cooldown: e.target.value })
                      }
                    />
                  </Field>
                </div>
              </details>
              <ExerciseNameSuggestions id="nomi-esercizi" />
              {(["warmup", "exercises"] as const).map((phase) => {
                const warmup = phase === "warmup";
                const guided = Boolean(draft.guidedCategory) && !warmup;
                const rows: WorkoutExercise[] = active[phase] ?? [];
                return (
                  <div key={phase}>
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-2">
                      <h4 className="text-base font-semibold">
                        {warmup ? "Warm up" : "Workout"}
                      </h4>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={rows.length >= 30}
                        onClick={() =>
                          setSession(active.id, {
                            [phase]: [
                              ...rows,
                              warmup
                                ? {
                                    ...exercise(),
                                    sets: 1,
                                    reps: "",
                                    restSeconds: 0,
                                  }
                                : exercise(),
                            ],
                          })
                        }
                      >
                        <Plus />{" "}
                        {warmup ? "Aggiungi al Warm up" : "Aggiungi esercizio"}
                      </Button>
                    </div>
                    <div className="divide-y">
                      {rows.map((ex, j) => (
                        <div key={ex.id} className="space-y-2 py-3">
                          <div className="grid grid-cols-3 gap-2 sm:grid-cols-[minmax(0,1.6fr)_4rem_minmax(0,1fr)_5.5rem_2rem] sm:items-end">
                            <div className="col-span-2 min-w-0 sm:col-span-1">
                              <Field
                                label={`${warmup ? "Warm up" : "Esercizio"} ${j + 1}`}
                              >
                                <input
                                  className={control}
                                  list="nomi-esercizi"
                                  value={ex.name}
                                  placeholder="Nome esercizio"
                                  onChange={(e) =>
                                    setExercise(active.id, phase, ex.id, {
                                      name: e.target.value,
                                    })
                                  }
                                />
                              </Field>
                            </div>
                            <Button
                              type="button"
                              size="icon"
                              variant="ghost"
                              className="col-start-3 row-start-1 self-end justify-self-end sm:col-start-5 sm:row-start-1"
                              aria-label={`Rimuovi ${warmup ? "Warm up" : "esercizio"} ${j + 1} dalla sessione ${activeIndex + 1}`}
                              onClick={() =>
                                setSession(active.id, {
                                  [phase]: rows.filter((x) => x.id !== ex.id),
                                })
                              }
                            >
                              <Trash2 />
                            </Button>
                            <Field label="Serie">
                              <input
                                className={control}
                                type="number"
                                min={1}
                                max={20}
                                required
                                value={Number.isNaN(ex.sets) ? "" : ex.sets}
                                onChange={(e) =>
                                  setExercise(active.id, phase, ex.id, {
                                    sets: e.target.valueAsNumber,
                                  })
                                }
                              />
                            </Field>
                            <Field
                              label={
                                guided
                                  ? "Rip. (senza livelli)"
                                  : "Rip. / durata"
                              }
                            >
                              <input
                                className={control}
                                value={ex.reps}
                                onChange={(e) =>
                                  setExercise(active.id, phase, ex.id, {
                                    reps: e.target.value,
                                  })
                                }
                              />
                            </Field>
                            <Field label="Rec. (s)">
                              <input
                                className={control}
                                type="number"
                                min={0}
                                max={900}
                                required
                                value={
                                  Number.isNaN(ex.restSeconds)
                                    ? ""
                                    : ex.restSeconds
                                }
                                onChange={(e) =>
                                  setExercise(active.id, phase, ex.id, {
                                    restSeconds: e.target.valueAsNumber,
                                  })
                                }
                              />
                            </Field>
                          </div>
                          {guided && (
                            <GuidedExerciseFields
                              exercise={ex}
                              set={(patch) =>
                                setExercise(active.id, phase, ex.id, patch)
                              }
                            />
                          )}
                          <details className="group">
                            <summary className="flex min-h-9 cursor-pointer list-none items-center gap-1 text-xs font-medium text-muted-foreground">
                              <ChevronDown
                                className="size-3 transition-transform group-open:rotate-180"
                                aria-hidden
                              />
                              {guided || warmup
                                ? "Note e video"
                                : "Note, video e carichi"}
                              {(ex.notes || ex.videoUrl || ex.lift) && (
                                <span aria-hidden> ·</span>
                              )}
                            </summary>
                            <div className="grid gap-3 sm:grid-cols-2">
                              <Field label="Note esercizio">
                                <input
                                  className={control}
                                  value={ex.notes}
                                  onChange={(e) =>
                                    setExercise(active.id, phase, ex.id, {
                                      notes: e.target.value,
                                    })
                                  }
                                />
                              </Field>
                              {!guided && !warmup && (
                                <Field label="Percentuali riferite a">
                                  <input
                                    className={control}
                                    maxLength={100}
                                    value={ex.lift?.name ?? ""}
                                    placeholder={ex.name || "Es. Back Squat"}
                                    onChange={(e) =>
                                      setExercise(active.id, phase, ex.id, {
                                        lift: e.target.value
                                          ? { ...ex.lift, name: e.target.value }
                                          : undefined,
                                      })
                                    }
                                  />
                                </Field>
                              )}
                              <Field label="Link video">
                                <input
                                  className={control}
                                  inputMode="url"
                                  value={ex.videoUrl ?? ""}
                                  placeholder="https://"
                                  onChange={(e) =>
                                    setExercise(active.id, phase, ex.id, {
                                      videoUrl: e.target.value,
                                    })
                                  }
                                />
                              </Field>
                            </div>
                          </details>
                        </div>
                      ))}
                      {!warmup && !rows.length && (
                        <p className="py-4 text-sm text-muted-foreground">
                          Nessun esercizio in questa sessione.
                        </p>
                      )}
                    </div>
                  </div>
                );
              })}
            </section>
          ) : (
            <p className="rounded-2xl border bg-card p-5 text-sm text-muted-foreground">
              Aggiungi una sessione per inserire gli esercizi.
            </p>
          )}
        </div>
        <FormError message={error} />
        <div className="crm-form-actions">
          <EditorCancel />
          <Button type="submit">Salva piano</Button>
        </div>
      </form>
    </Editor>
  );
}
export function AssignmentEditor({
  planId,
  studentId,
  close,
}: {
  planId?: string;
  studentId?: string;
  close: () => void;
}) {
  const state = useCrm();
  const can = useCan();
  const today = todayRome();
  const [student, setStudent] = useState(studentId ?? ""),
    [plan, setPlan] = useState(planId ?? ""),
    [startChoice, setStartChoice] = useState<string | null>(null),
    [coachChoice, setCoachChoice] = useState<string | null>(null),
    [error, setError] = useState("");
  const source = state.plans?.find((p) => p.id === plan);
  const selectedStudent = state.students.find((s) => s.id === student);
  const fixedPlan = planId
    ? state.plans?.find((p) => p.id === planId)
    : undefined;
  // A plan belongs to one client or to one guided program: only they can receive it.
  const fits = (p: WorkoutPlan, s: CrmStudent) =>
    p.studentId
      ? p.studentId === s.id
      : p.guidedCategory
        ? Boolean(
            s.guidedPrograms?.some((g) => g.category === p.guidedCategory),
          )
        : true;
  const students = state.students.filter(
    (s) =>
      !s.archived &&
      studentAccess(state, s).plans &&
      (!fixedPlan || fits(fixedPlan, s)),
  );
  const plans = (state.plans ?? []).filter(
    (p) =>
      p.status === "published" &&
      (!selectedStudent || fits(p, selectedStudent)),
  );
  const category = source?.guidedCategory;
  const track = activePlans(state.assignments).filter(
    (a) =>
      a.studentId === student &&
      (a.guidedCategory ?? null) === (category ?? null),
  );
  // Rhythm anchor: the guided enrollment day, or the Coaching online subscription start.
  const enrolledOn = category
    ? selectedStudent?.guidedPrograms?.find((g) => g.category === category)
        ?.startsOn
    : currentSubscription(selectedStudent?.onlineSubscriptions, today)
        ?.startsOn;
  // Next cycle of the same track, until the admin picks another day.
  const startsOn = startChoice ?? nextCycleStart(track, today, enrolledOn);
  const endsOn = cycleEnd(startsOn);
  const clash = track.find((a) =>
    periodsOverlap(assignmentPeriod(a), { startsOn, endsOn }),
  );
  const suggestedCoach = selectedStudent
    ? defaultPlanCoachId(state, selectedStudent, startsOn)
    : undefined;
  const coach = coachChoice ?? suggestedCoach ?? "";
  return (
    <Editor
      title="Assegna piano"
      description="Ogni piano dura un ciclo di 4 settimane. Viene conservata una copia del piano al momento dell’assegnazione."
      close={close}
    >
      <form
        className="crm-editor-form"
        onSubmit={async (e) => {
          e.preventDefault();
          try {
            await updateCrm((s) => {
              const from = s.plans?.find((p) => p.id === plan);
              if (!from || !student)
                throw new Error(
                  "Seleziona uno studente e un piano pubblicato.",
                );
              const item: PlanAssignment = {
                id: crypto.randomUUID(),
                studentId: student,
                planId: plan,
                month: startsOn.slice(0, 7),
                startsOn,
                endsOn,
                ...(from.guidedCategory
                  ? {
                      guidedCategory: from.guidedCategory,
                      blockNumber: from.blockNumber ?? 1,
                      level:
                        s.students
                          .find((x) => x.id === student)
                          ?.guidedPrograms?.find(
                            (g) => g.category === from.guidedCategory,
                          )?.level ?? "base",
                    }
                  : {}),
                ...(coach ? { coachId: coach } : {}),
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
              return {
                ...s,
                assignments: [...(s.assignments ?? []), item],
              };
            });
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
            disabled={Boolean(studentId)}
            value={student}
            onChange={(e) => {
              setStudent(e.target.value);
              setStartChoice(null);
              setCoachChoice(null);
            }}
          >
            <option value="">Seleziona studente…</option>
            {students.map((s) => (
              <option key={s.id} value={s.id}>
                {s.firstName} {s.lastName}
              </option>
            ))}
          </SelectControl>
        </Field>
        <Field label="Piano *">
          <SelectControl
            className={control}
            required
            disabled={Boolean(planId)}
            value={plan}
            onChange={(e) => {
              setPlan(e.target.value);
              setStartChoice(null);
            }}
          >
            <option value="">Seleziona piano…</option>
            {plans.map((p) => (
              <option key={p.id} value={p.id}>
                {p.guidedCategory
                  ? `${guidedLabel(p.guidedCategory)}${p.blockNumber ? ` · Blocco ${p.blockNumber}` : ""} · ${p.title}`
                  : p.title}
              </option>
            ))}
          </SelectControl>
        </Field>
        <Field
          label="Inizio del ciclo *"
          hint={`Fine del ciclo: ${formatDay(endsOn)} (4 settimane).`}
        >
          <DatePicker
            required
            value={startsOn}
            onChange={(v) => {
              setStartChoice(v);
              setCoachChoice(null);
            }}
          />
        </Field>
        {can("coaching") && (
          <Field
            label="Coach del piano"
            hint={
              coachChoice === null && suggestedCoach
                ? "Quello scelto per questo programma del pacchetto."
                : "Il coach che segue questo piano."
            }
          >
            <SelectControl
              className={control}
              value={coach}
              onChange={(e) => setCoachChoice(e.target.value)}
            >
              <option value="">Nessun coach</option>
              {state.admins.map((admin) => (
                <option key={admin.id} value={admin.id}>
                  {admin.name}
                </option>
              ))}
            </SelectControl>
          </Field>
        )}
        {clash && (
          <p className="rounded-xl bg-muted p-4 text-xs" role="status">
            Si sovrappone a <strong>{clash.snapshot.title}</strong> (
            {periodLabel(clash)}): scegli un inizio dopo il{" "}
            {formatDay(assignmentPeriod(clash).endsOn)} o rimuovi
            quell’assegnazione.
          </p>
        )}
        <FormError message={error} />
        <div className="crm-form-actions">
          <EditorCancel />
          <Button type="submit" disabled={Boolean(clash)}>
            Assegna piano
          </Button>
        </div>
      </form>
    </Editor>
  );
}

/** Block number, intro, week titles and load basis of a guided block. */
function GuidedBlockFields({
  draft,
  setDraft,
}: {
  draft: WorkoutPlan;
  setDraft: React.Dispatch<React.SetStateAction<WorkoutPlan>>;
}) {
  const weekNumbers = [
    ...new Set(draft.sessions.map((s) => s.week ?? 1)),
  ].toSorted((a, b) => a - b);
  const week = (n: number) =>
    draft.weeks?.find((w) => w.week === n) ?? {
      week: n,
      title: "",
      guidance: "",
    };
  const setWeek = (
    n: number,
    patch: Partial<{ title: string; guidance: string }>,
  ) =>
    setDraft((d) => {
      const next = { ...week(n), ...patch };
      const others = (d.weeks ?? []).filter((w) => w.week !== n);
      const weeks = (next.title || next.guidance ? [...others, next] : others)
        .toSorted((a, b) => a.week - b.week)
        .slice(0, 8);
      return { ...d, weeks: weeks.length ? weeks : undefined };
    });
  return (
    <details open className="rounded-xl border bg-card px-4 py-3">
      <summary className="cursor-pointer text-sm font-semibold">
        Blocco del programma guidato
      </summary>
      <div className="mt-3 space-y-3">
        <div className="grid gap-3 sm:grid-cols-[8rem_minmax(0,1fr)_8rem]">
          <Field label="Numero blocco *">
            <input
              className={control}
              type="number"
              min={1}
              max={99}
              required
              value={draft.blockNumber ?? ""}
              onChange={(e) =>
                setDraft((d) => ({
                  ...d,
                  blockNumber: Number.isNaN(e.target.valueAsNumber)
                    ? undefined
                    : e.target.valueAsNumber,
                }))
              }
            />
          </Field>
          <LoadBasisFields draft={draft} setDraft={setDraft} />
        </div>
        <Field label="Introduzione del blocco (legenda, zone, regole)">
          <textarea
            className={control}
            rows={6}
            maxLength={20000}
            value={draft.intro ?? ""}
            onChange={(e) =>
              setDraft((d) => ({ ...d, intro: e.target.value || undefined }))
            }
          />
        </Field>
        {weekNumbers.slice(0, 8).map((n) => (
          <div
            key={n}
            className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]"
          >
            <Field label={`Settimana ${n} · titolo`}>
              <input
                className={control}
                maxLength={200}
                value={week(n).title}
                placeholder="Es. Test week"
                onChange={(e) => setWeek(n, { title: e.target.value })}
              />
            </Field>
            <Field label={`Settimana ${n} · obiettivo`}>
              <input
                className={control}
                maxLength={4000}
                value={week(n).guidance}
                onChange={(e) => setWeek(n, { guidance: e.target.value })}
              />
            </Field>
          </div>
        ))}
      </div>
    </details>
  );
}

/** Which max the percentages of a plan are computed from. */
function LoadBasisFields({
  draft,
  setDraft,
}: {
  draft: WorkoutPlan;
  setDraft: React.Dispatch<React.SetStateAction<WorkoutPlan>>;
}) {
  return (
    <>
      <Field
        label="Base dei carichi"
        hint="Le percentuali si calcolano da questo massimale × fattore."
      >
        <SelectControl
          className={control}
          value={String(draft.loadBasis?.rm ?? "")}
          onChange={(e) =>
            setDraft((d) => ({
              ...d,
              loadBasis: e.target.value
                ? {
                    rm: Number(e.target.value) as 1 | 3 | 5,
                    factor: d.loadBasis?.factor ?? 1,
                  }
                : undefined,
            }))
          }
        >
          <option value="">Nessuna</option>
          <option value="1">1RM</option>
          <option value="3">3RM</option>
          <option value="5">5RM</option>
        </SelectControl>
      </Field>
      <Field label="Fattore">
        <input
          className={control}
          type="number"
          step="0.01"
          min={0.5}
          max={1.5}
          disabled={!draft.loadBasis}
          value={draft.loadBasis?.factor ?? ""}
          onChange={(e) =>
            setDraft((d) =>
              d.loadBasis
                ? {
                    ...d,
                    loadBasis: {
                      ...d.loadBasis,
                      factor: e.target.valueAsNumber || 1,
                    },
                  }
                : d,
            )
          }
        />
      </Field>
    </>
  );
}

/** BASE and AVANZATO prescriptions, group, lift link and test of a guided exercise. */
function GuidedExerciseFields({
  exercise,
  set,
}: {
  exercise: WorkoutExercise;
  set: (patch: Partial<WorkoutExercise>) => void;
}) {
  const levels = exercise.levels ?? { base: "", advanced: "" };
  return (
    <div className="space-y-3 rounded-lg bg-subtle p-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="BASE *">
          <input
            className={control}
            maxLength={500}
            value={levels.base}
            placeholder="Es. 4 × 5 @ 65%"
            onChange={(e) =>
              set({ levels: { ...levels, base: e.target.value } })
            }
          />
        </Field>
        <Field label="AVANZATO *">
          <input
            className={control}
            maxLength={500}
            value={levels.advanced}
            placeholder="Es. 4 × 6 @ 75% + AMRAP"
            onChange={(e) =>
              set({ levels: { ...levels, advanced: e.target.value } })
            }
          />
        </Field>
      </div>
      <div className="grid gap-3 sm:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_5rem_6rem]">
        <Field label="Gruppo (superset, circuito…)">
          <input
            className={control}
            maxLength={160}
            value={exercise.group ?? ""}
            placeholder="Es. Superset A · 4 giri"
            onChange={(e) => set({ group: e.target.value || undefined })}
          />
        </Field>
        <Field label="Percentuali riferite a">
          <input
            className={control}
            maxLength={100}
            value={exercise.lift?.name ?? ""}
            placeholder="Es. Back Squat"
            onChange={(e) =>
              set({
                lift: e.target.value
                  ? { ...exercise.lift, name: e.target.value }
                  : undefined,
              })
            }
          />
        </Field>
        <Field label="× fattore">
          <input
            className={control}
            type="number"
            step="0.01"
            min={0.1}
            max={2}
            disabled={!exercise.lift}
            value={exercise.lift?.factor ?? ""}
            placeholder="1"
            onChange={(e) =>
              exercise.lift &&
              set({
                lift: {
                  name: exercise.lift.name,
                  ...(Number.isNaN(e.target.valueAsNumber)
                    ? {}
                    : { factor: e.target.valueAsNumber }),
                },
              })
            }
          />
        </Field>
        <Field label="Test">
          <SelectControl
            className={control}
            value={String(exercise.test?.rm ?? "")}
            onChange={(e) =>
              set({
                test: e.target.value
                  ? { rm: Number(e.target.value) as 1 | 3 | 5 }
                  : undefined,
              })
            }
          >
            <option value="">No</option>
            <option value="1">1RM</option>
            <option value="3">3RM</option>
            <option value="5">5RM</option>
          </SelectControl>
        </Field>
      </div>
    </div>
  );
}
