"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { DatePicker } from "@/components/ui/date-time-picker";
import { SelectControl } from "@/components/ui/select-control";
import { ConfirmDialog } from "./confirm-dialog";
import { todayRome } from "./fitness-logic";
import {
  assignGuidedBlocks,
  setGuidedEnrollment,
  type AssignableRow,
} from "./guided-todo";
import { applyDraftPlan, type McpDraftInput } from "./mcp-plans";
import {
  formatDay,
  guidedCategories,
  guidedLabel,
  guidedLevels,
  levelLabel,
  type GuidedCategory,
  type GuidedLevel,
} from "./plan-cycles";
import { updateCrm, useCrm } from "./store";
import { studentAccess } from "./tier-access";
import { Editor, EditorCancel, Field, FormError, control } from "./ui";

/** Confirms the blocks about to be given, one line per student. */
export function AssignBlocksDialog({
  rows,
  close,
}: {
  /** Empty when the dialog is closed. */
  rows: AssignableRow[];
  close: () => void;
}) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const line = ({ student, category, level, state }: AssignableRow) =>
    `${student.firstName} ${student.lastName}, ${guidedLabel(category)} Blocco ${state.blockNumber} (${levelLabel(level)}) dal ${formatDay(state.dueOn)}`;
  return (
    <ConfirmDialog
      open={rows.length > 0}
      busy={busy}
      error={error}
      title={
        rows.length === 1
          ? `Assegnare il Blocco ${rows[0]!.state.blockNumber}?`
          : `Assegnare ${rows.length} blocchi?`
      }
      description={`${rows.length === 1 ? "Lo studente lo riceve" : "Ogni studente riceve il suo"} per quattro settimane: ${rows.map(line).join("; ")}.`}
      confirmLabel="Assegna"
      onCancel={() => {
        setError("");
        close();
      }}
      onConfirm={async () => {
        setBusy(true);
        setError("");
        try {
          await updateCrm((s) => assignGuidedBlocks(s, rows));
          close();
        } catch (e) {
          setError((e as Error).message);
        } finally {
          setBusy(false);
        }
      }}
    />
  );
}

/** Enrolls a student; program and student can be already chosen by the page. */
export function EnrollDialog({
  category: fixedCategory,
  studentId,
  level: startLevel = "base",
  close,
}: {
  category?: GuidedCategory;
  studentId?: string;
  level?: GuidedLevel;
  close: () => void;
}) {
  const state = useCrm();
  const [category, setCategory] = useState<GuidedCategory | "">(
      fixedCategory ?? "",
    ),
    [student, setStudent] = useState(studentId ?? ""),
    [startsOn, setStartsOn] = useState(todayRome()),
    [level, setLevel] = useState<GuidedLevel>(startLevel),
    [error, setError] = useState("");
  const options = state.students
    .filter(
      (s) =>
        !s.archived &&
        (s.id === studentId ||
          (studentAccess(state, s).guided &&
            !s.guidedPrograms?.some((g) => g.category === category))),
    )
    .toSorted((a, b) =>
      `${a.lastName} ${a.firstName}`.localeCompare(
        `${b.lastName} ${b.firstName}`,
        "it",
      ),
    );
  return (
    <Editor
      title={
        fixedCategory
          ? `Iscrivi a ${guidedLabel(fixedCategory)}`
          : "Iscrivi a un programma guidato"
      }
      description="Lo studente parte dal Blocco 1 e passa al successivo ogni quattro settimane da questa data. Chi lo aveva già seguito riparte dal blocco dopo l’ultimo ricevuto."
      close={close}
    >
      <form
        className="crm-editor-form"
        onSubmit={async (e) => {
          e.preventDefault();
          try {
            if (!category) throw new Error("Seleziona un programma.");
            if (!student) throw new Error("Seleziona uno studente.");
            await updateCrm((s) =>
              setGuidedEnrollment(s, student, category, { startsOn, level }),
            );
            close();
          } catch (e) {
            setError((e as Error).message);
          }
        }}
      >
        {!fixedCategory && (
          <Field label="Programma *">
            <SelectControl
              className={control}
              required
              value={category}
              onChange={(e) => {
                setCategory(e.target.value as GuidedCategory);
                if (!studentId) setStudent("");
              }}
            >
              <option value="">Seleziona programma…</option>
              {guidedCategories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </SelectControl>
          </Field>
        )}
        <Field
          label="Studente *"
          hint={
            options.length
              ? undefined
              : "Nessuno studente disponibile: serve il tier Programma guidato."
          }
        >
          <SelectControl
            className={control}
            required
            disabled={Boolean(studentId)}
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
export function ImportBlockDialog({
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
