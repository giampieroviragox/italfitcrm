"use client";
import { DatePicker, TimePicker } from "@/components/ui/date-time-picker";
import { SelectControl } from "@/components/ui/select-control";
import { useId, useState, type ReactNode } from "react";
import { useClock } from "./use-clock";
import {
  durationLabel,
  periodFromFields,
  type AvailabilitySelection,
} from "./availability-time";
import { Clock3, Minus, Plus, Trash2 } from "lucide-react";
import { Slider } from "radix-ui";
import { Button } from "@/components/ui/button";
import { Editor, EditorCancel, Field, FormError, control } from "./ui";
import {
  availabilityCapacity,
  availabilityDurationMinutes,
  maxAvailabilityCapacity,
  type AvailabilitySlot,
} from "./availability";
import type { LessonVenue } from "./lesson-wallet";
import { isTrainingVenue, trainingVenues } from "./training-venues";

const sliderMaxCapacity = 15;

export function AvailabilityEditor({
  selection,
  close,
  apply,
  roster,
}: {
  selection: AvailabilitySelection;
  /** Enrolled students of a published period, shown under the form. */
  roster?: (venue: LessonVenue | undefined) => ReactNode;
  close: () => void;
  apply: (
    next: AvailabilitySlot | undefined,
    previous?: AvailabilitySlot,
  ) => void;
}) {
  const now = useClock();
  const defaults = {
    date: selection.date,
    start: selection.start,
    end: selection.end,
    venue: selection.existing?.venue ?? ("" as const),
    capacity: String(
      selection.existing ? availabilityCapacity(selection.existing) : 1,
    ),
  };
  const [values, setValues] = useState(defaults);
  const [error, setError] = useState("");
  const capacityHintId = useId();
  const enteredCapacity = Number(values.capacity);
  const sliderCapacity = Math.min(
    sliderMaxCapacity,
    Math.max(1, Math.round(enteredCapacity)),
  );
  let period: AvailabilitySlot | null = null;
  let validation = "";
  try {
    period = periodFromFields(
      values.date,
      values.start,
      values.end,
      enteredCapacity,
      values.venue || undefined,
    );
  } catch (e) {
    validation = (e as Error).message;
  }
  const capacity = period ? availabilityCapacity(period) : 0;
  const update = (
    key: "date" | "start" | "end" | "capacity",
    value: string,
  ) => {
    setValues((current) => ({ ...current, [key]: value }));
    setError("");
  };
  const stepCapacity = (step: -1 | 1) => {
    const current =
      step === 1 ? Math.floor(enteredCapacity) : Math.ceil(enteredCapacity);
    const next = Math.min(maxAvailabilityCapacity, Math.max(1, current + step));
    update("capacity", String(next));
  };
  const submit = (next: AvailabilitySlot | undefined) => {
    try {
      if (next && Date.parse(next.start) <= now)
        throw new Error("Scegli un orario futuro.");
      apply(next, selection.existing);
      close();
    } catch (e) {
      setError((e as Error).message);
    }
  };
  return (
    <Editor
      centered
      title={
        selection.existing ? "Modifica disponibilità" : "Nuova disponibilità"
      }
      description={
        selection.existing
          ? "Modifica l’orario condiviso e la capienza, oppure iscrivi uno studente."
          : "Imposta un orario condiviso e il numero massimo di studenti che possono prenotarlo."
      }
      dirty={JSON.stringify(values) !== JSON.stringify(defaults)}
      close={close}
    >
      <form
        className="crm-editor-form"
        onSubmit={(event) => {
          event.preventDefault();
          if (!period) {
            setError(validation);
            return;
          }
          if (!values.venue) {
            setError("Seleziona la sede della fascia.");
            return;
          }
          submit(period);
        }}
      >
        <Field label="Giorno">
          <DatePicker
            required
            value={values.date}
            onChange={(v) => update("date", v)}
          />
        </Field>
        <div className="grid grid-cols-2 gap-4">
          <Field label="Dalle">
            <TimePicker
              required
              value={values.start}
              onChange={(v) => update("start", v)}
            />
          </Field>
          <Field label="Alle" hint="00:00 indica mezzanotte, a fine giornata.">
            <TimePicker
              required
              value={values.end === "24:00" ? "00:00" : values.end}
              onChange={(v) => update("end", v === "00:00" ? "24:00" : v)}
            />
          </Field>
        </div>
        <Field label="Sede">
          <SelectControl
            required
            value={values.venue}
            onChange={(event) => {
              const venue = event.target.value;
              setValues({
                ...values,
                venue: isTrainingVenue(venue) ? venue : "",
              });
              setError("");
            }}
          >
            <option value="">Seleziona la sede</option>
            <option value="milano">{trainingVenues.milano}</option>
            <option value="monza">{trainingVenues.monza}</option>
          </SelectControl>
        </Field>
        <fieldset className="min-w-0">
          <legend className="text-sm font-medium">Capienza della fascia</legend>
          <div className="mt-1.5 grid items-start gap-2 min-[480px]:grid-cols-[minmax(0,1fr)_auto] min-[480px]:gap-5">
            <div className="min-w-0">
              <Slider.Root
                className="relative flex h-11 w-full touch-none cursor-pointer items-center select-none"
                min={1}
                max={sliderMaxCapacity}
                value={[sliderCapacity]}
                onValueChange={([next]) => update("capacity", String(next))}
                onKeyDown={(event) => {
                  if (
                    event.key === "End" &&
                    enteredCapacity > sliderMaxCapacity
                  ) {
                    update("capacity", String(sliderMaxCapacity));
                  }
                }}
              >
                <Slider.Track className="relative h-1.5 grow overflow-hidden rounded-full bg-input">
                  <Slider.Range className="absolute h-full rounded-full bg-primary" />
                </Slider.Track>
                <Slider.Thumb
                  aria-label="Capienza da 1 a 15 posti"
                  aria-describedby={capacityHintId}
                  className="block size-5 rounded-full border-2 border-primary bg-card shadow-sm outline-none focus-visible:ring-[3px] focus-visible:ring-primary/35"
                />
              </Slider.Root>
              <div
                aria-hidden="true"
                className="-mt-1.5 flex justify-between text-xs tabular-nums text-muted-foreground"
              >
                <span>1</span>
                <span>{sliderMaxCapacity}</span>
              </div>
            </div>
            <div className="flex items-center gap-1">
              <Button
                type="button"
                variant="outline"
                size="icon-lg"
                aria-label="Togli un posto"
                disabled={enteredCapacity <= 1}
                onClick={() => stepCapacity(-1)}
              >
                <Minus aria-hidden />
              </Button>
              <input
                aria-label="Numero di posti"
                aria-describedby={capacityHintId}
                className={`${control} h-11 flex-1 px-1! text-center text-base! tabular-nums [appearance:textfield] min-[480px]:w-14! [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none`}
                type="number"
                min={1}
                max={maxAvailabilityCapacity}
                step={1}
                required
                value={values.capacity}
                onChange={(event) => update("capacity", event.target.value)}
              />
              <Button
                type="button"
                variant="outline"
                size="icon-lg"
                aria-label="Aggiungi un posto"
                disabled={enteredCapacity >= maxAvailabilityCapacity}
                onClick={() => stepCapacity(1)}
              >
                <Plus aria-hidden />
              </Button>
            </div>
          </div>
          <p
            id={capacityHintId}
            className="mt-1.5 text-xs text-muted-foreground"
          >
            Ogni prenotazione copre tutto l’orario selezionato.
          </p>
        </fieldset>
        <div
          className="flex items-start gap-3 rounded-xl bg-muted px-4 py-3.5"
          aria-live="polite"
        >
          <Clock3 className="mt-0.5 size-4 shrink-0" aria-hidden />
          <div>
            <p className="text-sm font-medium">
              {period
                ? `${values.start}–${values.end} · ${durationLabel(availabilityDurationMinutes(period))}`
                : "Controlla orario e numero di posti"}
            </p>
            <p className="mt-1 text-xs leading-5">
              {period
                ? capacity === 1
                  ? "1 studente per l’intera fascia."
                  : `Fino a ${capacity} studenti in contemporanea.`
                : validation}
            </p>
          </div>
        </div>
        <FormError message={error} />
        <div className="crm-form-actions">
          {selection.existing && (
            <Button
              type="button"
              variant="ghost"
              className="mr-auto text-destructive"
              onClick={() => submit(undefined)}
            >
              <Trash2 className="size-4" />
              Rimuovi
            </Button>
          )}
          <EditorCancel />
          <Button type="submit">
            {selection.existing ? "Aggiorna fascia" : "Aggiungi al calendario"}
          </Button>
        </div>
      </form>
      {roster?.(values.venue || undefined)}
    </Editor>
  );
}
