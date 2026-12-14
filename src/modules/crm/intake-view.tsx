"use client";

import Link from "next/link";
import { useId, useRef, useState, type ReactNode } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ClipboardList,
  Flag,
  ImagePlus,
  Pencil,
  Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { DatePicker } from "@/components/ui/date-time-picker";
import { CheckboxControl } from "@/components/ui/checkbox-control";
import { SelectControl } from "@/components/ui/select-control";
import { formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import { FormError, control } from "./ui";
import { RaceForm, RaceLine } from "./cycle-feedback-view";
import { prepareChatPhoto } from "./chat-photo";
import {
  durationSeconds,
  formatIntakeDuration,
  intakeAnswerText,
  intakeInputValues,
  joinPhone,
  phonePrefixes,
  splitPhone,
  intakeLifts,
  intakeSections,
  maxIntakePhotos,
  missingIntakeFields,
  parseIntakeValues,
  type Intake,
  type IntakeCommand,
  type IntakeField,
  type IntakePhoto,
  type IntakeSection,
  type RaceInput,
} from "./intake";
import { minBirthDate } from "./student-birth-date";
import { todayRome } from "./fitness-logic";

export const intakePhotoSrc = (studentId: string, photo: IntakePhoto) =>
  `/api/questionario-iniziale/foto/${encodeURIComponent(studentId)}/${photo.id}`;
const requiredCount = intakeSections
  .flatMap((s) => s.fields)
  .filter((f) => f.required).length;

/** Home card while the questionnaire is not sent yet. */
export function IntakePrompt({
  intake,
  href,
}: {
  intake?: Intake;
  href: string;
}) {
  const answered =
    requiredCount - missingIntakeFields(intake?.answers ?? {}).length;
  return (
    <section className="mb-5 flex flex-wrap items-center gap-4 rounded-3xl border border-primary/40 bg-card p-5 sm:p-6">
      <span className="grid size-12 shrink-0 place-items-center rounded-full bg-primary/15 text-[var(--workspace-accent)]">
        <ClipboardList className="size-6" aria-hidden />
      </span>
      <div className="min-w-0 flex-1 basis-56">
        <p className="text-sm text-muted-foreground">
          {intake
            ? `Bozza salvata · ${answered} di ${requiredCount} risposte obbligatorie`
            : "Prima di iniziare"}
        </p>
        <h2 className="text-lg font-semibold tracking-tight">
          Questionario iniziale
        </h2>
        <p className="text-sm text-muted-foreground">
          Raccontaci di te: il coach lo usa per costruire il tuo programma.
        </p>
      </div>
      <Button asChild size="lg" className="w-full rounded-full sm:w-auto">
        <Link href={href}>
          {intake ? "Riprendi il questionario" : "Compila il questionario"}
          <ArrowRight className="size-4" />
        </Link>
      </Button>
    </section>
  );
}

function Question({
  field,
  error,
  children,
}: {
  field: IntakeField;
  error?: string;
  children: (props: {
    id: string;
    "aria-describedby"?: string;
    "aria-invalid"?: boolean;
  }) => ReactNode;
}) {
  const id = useId();
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  const describedBy =
    [field.hint ? hintId : "", error ? errorId : ""]
      .filter(Boolean)
      .join(" ") || undefined;
  return (
    <div className="space-y-1.5">
      <label
        id={`${id}-label`}
        htmlFor={id}
        className="block text-[15px] font-medium leading-6"
      >
        {field.label}
        {!field.required && (
          <span className="font-normal text-muted-foreground">
            {" "}
            (facoltativa)
          </span>
        )}
      </label>
      {field.hint && (
        <p id={hintId} className="text-sm text-muted-foreground">
          {field.hint}
        </p>
      )}
      {children({
        id,
        "aria-describedby": describedBy,
        "aria-invalid": error ? true : undefined,
      })}
      {error && (
        <p id={errorId} className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}

/** Dialling code with its flag, then the number. */
function PhoneInput({
  value,
  inputClassName,
  ...props
}: {
  id: string;
  "aria-describedby"?: string;
  "aria-invalid"?: boolean;
  value: string;
  inputClassName: string;
  onChange: (value: string) => void;
}) {
  const { prefix, number } = splitPhone(value);
  const [code, setCode] = useState(prefix);
  // The typed number keeps the chosen code even while it is empty.
  const current = value ? prefix : code;
  return (
    <div className="flex gap-2">
      <SelectControl
        aria-label="Prefisso"
        value={current}
        className="h-11 w-32 shrink-0 text-base sm:text-sm [&_.country]:sr-only"
        contentClassName="min-w-56"
        onChange={(e) => {
          setCode(e.target.value);
          if (number) props.onChange(joinPhone(e.target.value, number));
        }}
      >
        {phonePrefixes.map((p) => (
          <option key={p.code} value={p.code}>
            {p.flag} {p.code}
            <span className="country ml-2 text-muted-foreground">
              {p.country}
            </span>
          </option>
        ))}
      </SelectControl>
      <input
        id={props.id}
        aria-describedby={props["aria-describedby"]}
        aria-invalid={props["aria-invalid"]}
        type="tel"
        inputMode="tel"
        autoComplete="tel-national"
        maxLength={20}
        className={cn(inputClassName, "min-w-0 flex-1")}
        value={number}
        onChange={(e) =>
          props.onChange(
            joinPhone(current, e.target.value.replace(/[^\d\s().-]/g, "")),
          )
        }
      />
    </div>
  );
}

const pad = (n: number) => String(n).padStart(2, "0");
/** Hours, minutes and seconds from lists: no free text to misread. */
function DurationInput({
  field,
  value,
  onChange,
  ...props
}: {
  field: IntakeField;
  id: string;
  "aria-describedby"?: string;
  "aria-invalid"?: boolean;
  value: string;
  onChange: (value: string) => void;
}) {
  const seconds = durationSeconds(value);
  const parts =
    seconds === undefined
      ? { h: "", m: "", s: "" }
      : {
          h: String(Math.floor(seconds / 3600)),
          m: String(Math.floor((seconds % 3600) / 60)),
          s: String(seconds % 60),
        };
  const set = (key: "h" | "m" | "s", next: string) => {
    const all = { ...parts, [key]: next };
    if (!all.h && !all.m && !all.s) return onChange("");
    const total =
      Number(all.h || 0) * 3600 + Number(all.m || 0) * 60 + Number(all.s || 0);
    onChange(total ? formatIntakeDuration(total) : "0:00");
  };
  const units = [
    { key: "h", label: "ore", count: (field.maxHours ?? 9) + 1, Text: String },
    { key: "m", label: "min", count: 60, Text: pad },
    { key: "s", label: "sec", count: 60, Text: pad },
  ] as const;
  return (
    <div
      role="group"
      aria-labelledby={`${props.id}-label`}
      aria-describedby={props["aria-describedby"]}
      className="flex flex-wrap items-center gap-2"
    >
      {units.map(({ key, label, count, Text }, index) => (
        <label key={key} className="flex items-center gap-1.5">
          {/* Native lists: the wheel picker on phones, typing on computers. */}
          <select
            id={index === 0 ? props.id : undefined}
            aria-label={`${field.label}: ${label}`}
            aria-invalid={props["aria-invalid"]}
            value={parts[key]}
            className={`${control} h-11 w-20 text-base tabular-nums sm:text-sm`}
            onChange={(e) => set(key, e.target.value)}
          >
            <option value="">—</option>
            {Array.from({ length: count }, (_, n) => (
              <option key={n} value={String(n)}>
                {Text(n)}
              </option>
            ))}
          </select>
          <span className="text-sm text-muted-foreground">{label}</span>
        </label>
      ))}
      {value && (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-11"
          onClick={() => onChange("")}
        >
          Cancella
        </Button>
      )}
    </div>
  );
}

function FieldInput({
  field,
  value,
  error,
  today,
  onChange,
}: {
  field: IntakeField;
  value: string;
  error?: string;
  today: string;
  onChange: (value: string) => void;
}) {
  const input = `${control} text-base sm:text-sm`;
  return (
    <Question field={field} error={error}>
      {(props) =>
        field.type === "textarea" ? (
          <textarea
            {...props}
            rows={3}
            maxLength={2000}
            className={`${input} min-h-24 resize-y`}
            value={value}
            onChange={(e) => onChange(e.target.value)}
          />
        ) : field.type === "date" ? (
          <DatePicker
            {...props}
            value={value}
            min={minBirthDate}
            max={today}
            years={[1920, Number(today.slice(0, 4))]}
            onChange={onChange}
          />
        ) : field.type === "choice" ? (
          <div
            role="radiogroup"
            aria-label={field.label}
            className="flex flex-wrap gap-2"
          >
            {field.options?.map((option) => (
              <button
                key={option}
                type="button"
                role="radio"
                aria-checked={value === option}
                onClick={() => onChange(value === option ? "" : option)}
                className={cn(
                  "h-11 min-w-16 rounded-full border px-4 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-primary",
                  value === option
                    ? "border-primary bg-primary/15"
                    : "bg-card hover:bg-muted",
                )}
              >
                {field.key.endsWith("Reps") ? `${option}RM` : option}
              </button>
            ))}
          </div>
        ) : field.type === "phone" ? (
          <PhoneInput
            {...props}
            value={value}
            inputClassName={input}
            onChange={onChange}
          />
        ) : field.type === "duration" ? (
          <DurationInput
            {...props}
            field={field}
            value={value}
            onChange={onChange}
          />
        ) : field.type === "number" ? (
          <div className="relative">
            <input
              {...props}
              inputMode={field.decimals ? "decimal" : "numeric"}
              autoComplete="off"
              className={`${input} pr-16 tabular-nums`}
              value={value}
              onChange={(e) => onChange(e.target.value)}
            />
            {field.unit && (
              <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm text-muted-foreground">
                {field.unit}
              </span>
            )}
          </div>
        ) : (
          <input
            {...props}
            type="text"
            autoComplete="off"
            maxLength={300}
            className={input}
            value={value}
            onChange={(e) => onChange(e.target.value)}
          />
        )
      }
    </Question>
  );
}

/** Read-only answers, for the student once sent and for the team. */
export function IntakeAnswersView({
  intake,
  studentId,
  onEdit,
}: {
  intake: Intake;
  studentId: string;
  /** Opens a section of the form again (only while it is a draft). */
  onEdit?: (sectionIndex: number) => void;
}) {
  return (
    <div className="space-y-4">
      {intakeSections.map((section, index) => {
        const rows = section.fields.flatMap((field) => {
          const text = intakeAnswerText(field, intake.answers[field.key]);
          return text ? [{ field, text }] : [];
        });
        const races = section.id === "gare" ? intake.races : [];
        const photos = section.id === "corpo" ? intake.photos : [];
        return (
          <section
            key={section.id}
            aria-labelledby={`intake-${section.id}`}
            className="rounded-2xl border bg-card p-4 sm:p-5"
          >
            <div className="flex items-center justify-between gap-3">
              <h3
                id={`intake-${section.id}`}
                className="text-base font-semibold"
              >
                {section.title}
              </h3>
              {onEdit && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  aria-label={`Modifica ${section.title}`}
                  onClick={() => onEdit(index)}
                >
                  <Pencil className="size-4" />
                  Modifica
                </Button>
              )}
            </div>
            {rows.length || races.length || photos.length ? (
              <dl className="mt-3 grid gap-x-6 gap-y-3 sm:grid-cols-2">
                {rows.map(({ field, text }) => (
                  <div
                    key={field.key}
                    className={cn(field.type === "textarea" && "sm:col-span-2")}
                  >
                    <dt className="text-xs text-muted-foreground">
                      {field.label}
                    </dt>
                    <dd className="text-sm whitespace-pre-line break-words">
                      {field.type === "date" ? formatDate(text) : text}
                    </dd>
                  </div>
                ))}
                {races.length > 0 && (
                  <div className="sm:col-span-2">
                    <dt className="text-xs text-muted-foreground">
                      Gare in programma
                    </dt>
                    <dd className="mt-1 space-y-2">
                      {races.map((race, i) => (
                        <RaceLine
                          key={`${race.name}-${i}`}
                          race={race}
                          today={todayRome()}
                        />
                      ))}
                    </dd>
                  </div>
                )}
                {photos.length > 0 && (
                  <div className="sm:col-span-2">
                    <dt className="text-xs text-muted-foreground">Foto</dt>
                    <dd className="mt-1 flex flex-wrap gap-2">
                      {photos.map((photo) => (
                        <a
                          key={photo.id}
                          href={intakePhotoSrc(studentId, photo)}
                          target="_blank"
                          rel="noreferrer"
                          className="block overflow-hidden rounded-xl border"
                        >
                          {/* eslint-disable-next-line @next/next/no-img-element -- private photo behind an access check */}
                          <img
                            src={intakePhotoSrc(studentId, photo)}
                            alt="Foto del questionario"
                            width={photo.width}
                            height={photo.height}
                            className="h-32 w-auto object-cover"
                          />
                        </a>
                      ))}
                    </dd>
                  </div>
                )}
              </dl>
            ) : (
              <p className="mt-2 text-sm text-muted-foreground">
                Nessuna risposta.
              </p>
            )}
          </section>
        );
      })}
    </div>
  );
}

function PhotoPicker({
  studentId,
  photos,
  onAdd,
  onRemove,
}: {
  studentId: string;
  photos: IntakePhoto[];
  onAdd: (photo: {
    blob: Blob;
    width: number;
    height: number;
  }) => Promise<string>;
  onRemove: (id: string) => Promise<string>;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const run = async (action: () => Promise<string>) => {
    setBusy(true);
    setError("");
    try {
      setError(await action());
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="space-y-2">
      <p className="text-[15px] font-medium">
        Foto{" "}
        <span className="font-normal text-muted-foreground">(facoltative)</span>
      </p>
      <p className="text-sm text-muted-foreground">
        Fronte, lato e retro, con luce naturale. Le vedono solo i coach.
      </p>
      <div className="flex flex-wrap gap-2">
        {photos.map((photo) => (
          <div
            key={photo.id}
            className="relative overflow-hidden rounded-xl border"
          >
            {/* eslint-disable-next-line @next/next/no-img-element -- private photo behind an access check */}
            <img
              src={intakePhotoSrc(studentId, photo)}
              alt="Foto caricata"
              width={photo.width}
              height={photo.height}
              className="h-28 w-auto object-cover"
            />
            <Button
              type="button"
              size="icon"
              variant="secondary"
              aria-label="Togli la foto"
              disabled={busy}
              className="absolute top-1 right-1 size-8 rounded-full"
              onClick={() => void run(() => onRemove(photo.id))}
            >
              <Trash2 className="size-4" />
            </Button>
          </div>
        ))}
        {photos.length < maxIntakePhotos && (
          <button
            type="button"
            disabled={busy}
            onClick={() => input.current?.click()}
            className="grid h-28 w-24 place-items-center rounded-xl border border-dashed text-sm text-muted-foreground transition-colors hover:bg-muted disabled:opacity-60"
          >
            <span className="grid justify-items-center gap-1">
              <ImagePlus className="size-5" aria-hidden />
              {busy ? "Carico…" : "Aggiungi"}
            </span>
          </button>
        )}
      </div>
      <input
        ref={input}
        type="file"
        accept="image/*"
        className="sr-only"
        tabIndex={-1}
        aria-hidden
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) void run(async () => onAdd(await prepareChatPhoto(file)));
        }}
      />
      <FormError message={error} />
    </div>
  );
}

/**
 * The initial questionnaire, one section per step. Every step is saved as a
 * draft, so the student can stop and come back; the last step sends it.
 */
export function IntakeForm({
  studentId,
  intake,
  today,
  onSave,
  onAddPhoto,
  onRemovePhoto,
}: {
  studentId: string;
  intake?: Intake;
  today: string;
  /** Returns an error message, or "" when saved. */
  onSave: (command: IntakeCommand) => Promise<string>;
  onAddPhoto: (photo: {
    blob: Blob;
    width: number;
    height: number;
  }) => Promise<string>;
  onRemovePhoto: (id: string) => Promise<string>;
}) {
  const [step, setStep] = useState(0);
  const [values, setValues] = useState(() =>
    intakeInputValues(intake?.answers),
  );
  const [races, setRaces] = useState<RaceInput[]>(intake?.races ?? []);
  const [addingRace, setAddingRace] = useState(false);
  const [saved, setSaved] = useState(() =>
    JSON.stringify([intakeInputValues(intake?.answers), intake?.races ?? []]),
  );
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [privacy, setPrivacy] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const top = useRef<HTMLDivElement>(null);
  const review = step === intakeSections.length;
  const section: IntakeSection | undefined = intakeSections[step];
  const dirty = JSON.stringify([values, races]) !== saved;

  const save = async (submit: boolean, required: IntakeField[] = []) => {
    const parsed = parseIntakeValues(values, required);
    setErrors(parsed.errors);
    if (Object.keys(parsed.errors).length) {
      setError("Controlla le risposte evidenziate.");
      return false;
    }
    if (!submit && !dirty) return true;
    setPending(true);
    setError("");
    try {
      const failure = await onSave({
        answers: parsed.answers,
        races,
        submit,
        ...(submit ? { privacy } : {}),
      });
      if (failure) {
        setError(failure);
        return false;
      }
      setSaved(JSON.stringify([values, races]));
      return true;
    } finally {
      setPending(false);
    }
  };
  const go = async (next: number) => {
    const leaving = section && next > step ? section.fields : [];
    if (
      !(await save(
        false,
        leaving.filter((f) => f.required),
      ))
    )
      return;
    setNotice("Bozza salvata.");
    setStep(next);
    setAddingRace(false);
    top.current?.scrollIntoView({ block: "start" });
  };
  const set = (key: string, value: string) => {
    setValues((current) => ({ ...current, [key]: value }));
    setErrors((current) => {
      const next = { ...current };
      delete next[key];
      return next;
    });
    setNotice("");
  };
  const missing = missingIntakeFields(parseIntakeValues(values).answers);
  const preview: Intake = {
    status: "draft",
    answers: parseIntakeValues(values).answers,
    races,
    photos: intake?.photos ?? [],
    startedAt: intake?.startedAt ?? new Date().toISOString(),
    updatedAt: intake?.updatedAt ?? new Date().toISOString(),
  };
  const field = (f: IntakeField) => (
    <FieldInput
      key={f.key}
      field={f}
      value={values[f.key] ?? ""}
      error={errors[f.key]}
      today={today}
      onChange={(v) => set(f.key, v)}
    />
  );
  const steps = intakeSections.length + 1;
  return (
    <div ref={top} className="mx-auto max-w-2xl scroll-mt-24">
      <div className="mb-6">
        <div className="mb-2 flex items-baseline justify-between gap-3 text-xs text-muted-foreground">
          <span>
            Passo {step + 1} di {steps}
          </span>
          <span>{review ? "Riepilogo" : section?.title}</span>
        </div>
        <div
          className="grid gap-1"
          style={{ gridTemplateColumns: `repeat(${steps}, 1fr)` }}
          aria-hidden
        >
          {Array.from({ length: steps }, (_, i) => (
            <span
              key={i}
              className={cn(
                "h-1.5 rounded-full transition-colors",
                i <= step ? "bg-primary" : "bg-muted",
              )}
            />
          ))}
        </div>
      </div>

      {section && (
        <section aria-labelledby="intake-step-title" className="space-y-6">
          <div>
            <h2
              id="intake-step-title"
              className="text-2xl font-bold tracking-tight"
            >
              {section.title}
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              {section.description}
            </p>
          </div>
          {section.id === "corpo" ? (
            <>
              <div className="grid gap-5 sm:grid-cols-2">
                {section.fields.slice(0, 2).map(field)}
              </div>
              <fieldset className="space-y-3">
                <legend className="text-[15px] font-medium">
                  Circonferenze{" "}
                  <span className="font-normal text-muted-foreground">
                    (facoltative)
                  </span>
                </legend>
                <p className="text-sm text-muted-foreground">
                  Con un metro da sarta, nel punto più ampio (la vita
                  all’altezza dell’ombelico).
                </p>
                <div className="grid grid-cols-2 gap-4">
                  {section.fields.slice(2).map(field)}
                </div>
              </fieldset>
              <PhotoPicker
                studentId={studentId}
                photos={intake?.photos ?? []}
                onAdd={onAddPhoto}
                onRemove={onRemovePhoto}
              />
            </>
          ) : section.id === "forza" ? (
            <>
              {intakeLifts.map((lift) => (
                <fieldset
                  key={lift.key}
                  className="grid gap-4 rounded-2xl border bg-card p-4 sm:grid-cols-2"
                >
                  <legend className="sr-only">{lift.label}</legend>
                  {section.fields
                    .filter((f) => f.key.startsWith(lift.key))
                    .map(field)}
                </fieldset>
              ))}
              <div className="grid gap-5 sm:grid-cols-2">
                {section.fields
                  .filter((f) => f.key === "pullUps" || f.key === "pushUps")
                  .map(field)}
              </div>
              {section.fields
                .filter(
                  (f) =>
                    !intakeLifts.some((l) => f.key.startsWith(l.key)) &&
                    f.key !== "pullUps" &&
                    f.key !== "pushUps",
                )
                .map(field)}
            </>
          ) : section.id === "gare" ? (
            <>
              <div className="space-y-3">
                <p className="text-[15px] font-medium">
                  Hai gare o eventi in programma?{" "}
                  <span className="font-normal text-muted-foreground">
                    (facoltativo)
                  </span>
                </p>
                {races.length > 0 && (
                  <ul className="space-y-2">
                    {races.map((race, i) => (
                      <li
                        key={`${race.name}-${i}`}
                        className="flex items-start justify-between gap-3 rounded-2xl border bg-card p-4"
                      >
                        <RaceLine race={race} today={today} />
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          aria-label={`Togli ${race.name}`}
                          onClick={() =>
                            setRaces((list) => list.filter((_, j) => j !== i))
                          }
                        >
                          <Trash2 className="size-4" />
                        </Button>
                      </li>
                    ))}
                  </ul>
                )}
                {addingRace ? (
                  <RaceForm
                    today={today}
                    submitLabel="Aggiungi"
                    onSubmit={(race) => {
                      setRaces((list) => [...list, race]);
                      setAddingRace(false);
                    }}
                    onCancel={() => setAddingRace(false)}
                  />
                ) : (
                  <Button
                    type="button"
                    variant="outline"
                    className="w-full rounded-full"
                    disabled={races.length >= 10}
                    onClick={() => setAddingRace(true)}
                  >
                    <Flag className="size-4" />
                    Aggiungi una gara
                  </Button>
                )}
              </div>
              {section.fields.map(field)}
            </>
          ) : (
            section.fields.map(field)
          )}
          <FormError message={error} />
          <div className="flex flex-wrap items-center gap-2 border-t pt-5">
            {step > 0 && (
              <Button
                type="button"
                variant="outline"
                size="lg"
                className="rounded-full"
                disabled={pending}
                onClick={() => void go(step - 1)}
              >
                <ArrowLeft className="size-4" />
                Indietro
              </Button>
            )}
            <Button
              type="button"
              size="lg"
              className="ml-auto rounded-full"
              disabled={pending || addingRace}
              onClick={() => void go(step + 1)}
            >
              {pending ? "Salvataggio…" : "Avanti"}
              <ArrowRight className="size-4" />
            </Button>
          </div>
          <p
            aria-live="polite"
            className="text-center text-xs text-muted-foreground"
          >
            {notice ||
              "Le risposte si salvano a ogni passo: puoi interrompere e riprendere quando vuoi."}
          </p>
        </section>
      )}

      {review && (
        <div className="space-y-6">
          <div>
            <h2 className="text-2xl font-bold tracking-tight">Riepilogo</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Controlla le risposte e invia il questionario al coach. Dopo
              l’invio, per cambiare qualcosa scrivi al coach in chat.
            </p>
          </div>
          {missing.length > 0 && (
            <div className="rounded-2xl border border-destructive/40 bg-card p-4 text-sm">
              <p className="font-medium">Mancano ancora alcune risposte:</p>
              <ul className="mt-2 list-disc space-y-1 pl-5">
                {missing.map((f) => (
                  <li key={f.key}>
                    <button
                      type="button"
                      className="text-left underline underline-offset-4"
                      onClick={() =>
                        setStep(
                          intakeSections.findIndex((s) => s.fields.includes(f)),
                        )
                      }
                    >
                      {f.label}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <IntakeAnswersView
            intake={preview}
            studentId={studentId}
            onEdit={(index) => setStep(index)}
          />
          <label className="flex cursor-pointer items-start gap-3 text-sm leading-6">
            <CheckboxControl
              className="mt-1"
              checked={privacy}
              onChange={(event) => setPrivacy(event.target.checked)}
            />
            <span>
              Ho letto e accetto l’
              <Link
                href="/privacy"
                target="_blank"
                className="underline underline-offset-4"
              >
                informativa sulla privacy
              </Link>
              .
            </span>
          </label>
          <FormError message={error} />
          <div className="flex flex-wrap items-center gap-2 border-t pt-5">
            <Button
              type="button"
              variant="outline"
              size="lg"
              className="rounded-full"
              disabled={pending}
              onClick={() => setStep(step - 1)}
            >
              <ArrowLeft className="size-4" />
              Indietro
            </Button>
            <Button
              type="button"
              size="lg"
              className="ml-auto rounded-full"
              disabled={pending || missing.length > 0 || !privacy}
              onClick={() => void save(true)}
            >
              <Check className="size-4" />
              {pending ? "Invio…" : "Invia il questionario"}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

/** What the student sees once the questionnaire is sent. */
export function IntakeSent({
  intake,
  studentId,
}: {
  intake: Intake;
  studentId: string;
}) {
  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <div className="flex items-start gap-3 rounded-2xl border bg-card p-4">
        <span className="grid size-10 shrink-0 place-items-center rounded-full bg-primary/15 text-[var(--workspace-accent)]">
          <Check className="size-5" aria-hidden />
        </span>
        <div>
          <p className="font-semibold">Questionario inviato</p>
          <p className="text-sm text-muted-foreground">
            {intake.submittedAt
              ? `Il ${formatDate(intake.submittedAt.slice(0, 10))}. `
              : ""}
            Il coach lo usa per preparare il tuo programma. Per cambiare
            qualcosa scrivigli in chat.
          </p>
        </div>
      </div>
      <IntakeAnswersView intake={intake} studentId={studentId} />
    </div>
  );
}

/** The questionnaire on the student's profile, for the team. */
export function StaffIntake({
  student,
}: {
  student: { id: string; intake?: Intake };
}) {
  const intake = student.intake;
  return (
    <section aria-labelledby="intake-title" className="space-y-4">
      <div>
        <h2 id="intake-title" className="text-xl font-bold tracking-tight">
          Questionario iniziale
        </h2>
        <p className="text-sm text-muted-foreground">
          {intake?.status === "submitted" && intake.submittedAt
            ? `Inviato dallo studente il ${formatDate(intake.submittedAt.slice(0, 10))}. Massimali, gare, telefono e data di nascita sono già nella scheda.`
            : intake
              ? `Bozza dello studente, non ancora inviata · ultimo salvataggio il ${formatDate(intake.updatedAt.slice(0, 10))}.`
              : "Lo studente lo compila dalla sua area, dalla home o dal profilo."}
        </p>
      </div>
      {intake ? (
        <IntakeAnswersView intake={intake} studentId={student.id} />
      ) : (
        <p className="rounded-2xl border border-dashed p-6 text-center text-sm text-muted-foreground">
          Questionario non ancora compilato.
        </p>
      )}
    </section>
  );
}

/** Short status for the Coaching online client page. */
export function IntakeStatusCard({
  student,
}: {
  student: { id: string; intake?: Intake };
}) {
  const intake = student.intake;
  return (
    <section className="rounded-2xl border bg-card p-4">
      <h2 className="text-sm font-semibold">Questionario iniziale</h2>
      <p className="mt-2 text-sm text-muted-foreground">
        {intake?.status === "submitted" && intake.submittedAt
          ? `Inviato il ${formatDate(intake.submittedAt.slice(0, 10))}`
          : intake
            ? "Bozza non ancora inviata"
            : "Non ancora compilato"}
      </p>
      {intake?.status === "submitted" && intake.answers.mainGoal && (
        <p className="mt-2 line-clamp-3 text-sm">
          <span className="text-muted-foreground">Obiettivo: </span>
          {String(intake.answers.mainGoal)}
        </p>
      )}
      <Link
        href={`/admin/studenti/${encodeURIComponent(student.id)}?tab=intake`}
        className="mt-3 inline-block text-sm underline-offset-4 hover:underline"
      >
        {intake ? "Leggi le risposte" : "Apri la scheda"}
      </Link>
    </section>
  );
}
