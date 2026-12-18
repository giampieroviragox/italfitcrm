"use client";
import { defaultCoachName } from "./student-coach";
import { CoachSelect } from "./coach-select";
import { TierPicker } from "./tier-picker";
import { studentTierIds } from "./student-tiers";
import { useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { RadioChoiceGroup } from "@/components/ui/radio-choice-group";
import { useCrm, updateCrm, useRemoteMode } from "./store";
import {
  type CrmStudent,
  type PropertyValue,
  validPropertyValue,
} from "./model";
import {
  EditorCancel,
  Editor,
  Field,
  control,
  FormError,
  useEditorDirty,
} from "./ui";
import { birthDatePropertyId } from "./student-age";
import { PropertyField } from "./property-fields";
import { InviteDialog } from "./invite-button";
import { PhoneField } from "./phone-field";
import { formatDate } from "@/lib/format";
import type { LessonVenue } from "./lesson-wallet";
import { studentVenuePropertyId, trainingVenues } from "./training-venues";
const recordOnly = "Solo scheda",
  recordWithAccess = "Scheda e accesso";
const today = () =>
  new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Rome" }).format(
    new Date(),
  );
export function StudentCreateDialog({
  close,
  saved,
  venue,
}: {
  close: () => void;
  saved?: (id: string, accessRequested: boolean) => void;
  venue?: LessonVenue;
}) {
  const state = useCrm(),
    remote = useRemoteMode();
  const venueProperty =
    venue &&
    state.properties.find(
      (property) =>
        property.id === studentVenuePropertyId &&
        !property.archived &&
        validPropertyValue(property, trainingVenues[venue]),
    );
  const [firstName, setFirstName] = useState(""),
    [lastName, setLastName] = useState(""),
    [email, setEmail] = useState(""),
    [phone, setPhone] = useState(""),
    [coach, setCoach] = useState(defaultCoachName),
    [tierIds, setTierIds] = useState<string[]>(() => {
      const tiers = venue
        ? state.tiers.filter(
            (tier) => !tier.archived && tier.entitlements?.lessons,
          )
        : [];
      return tiers.length === 1 ? [tiers[0]!.id] : [];
    }),
    [joinedAt] = useState(today),
    [properties, setProperties] = useState((): Record<string, PropertyValue> =>
      venue && venueProperty
        ? { [studentVenuePropertyId]: trainingVenues[venue] }
        : {},
    ),
    [accessChoice, setAccessChoice] = useState(recordOnly),
    [error, setError] = useState(""),
    [created, setCreated] = useState<{ id: string; name: string } | null>(null);
  const giveAccess = remote && accessChoice === recordWithAccess;
  const shownProperties = state.properties.filter(
    (p) => !p.archived && (p.required || p === venueProperty),
  );
  if (created)
    return (
      <InviteDialog
        id={created.id}
        kind="student"
        createdName={created.name}
        close={() => {
          saved?.(created.id, true);
          close();
        }}
      />
    );
  return (
    <Editor
      centered
      title="Aggiungi studente"
      description="Crea la scheda e scegli se dare subito l’accesso all’area studente."
      close={close}
    >
      <form
        className="crm-editor-form"
        onSubmit={async (e) => {
          e.preventDefault();
          const id = crypto.randomUUID(),
            first = firstName.trim(),
            last = lastName.trim(),
            address = email.trim().toLowerCase();
          try {
            await updateCrm((current) => {
              if (
                !first ||
                !last ||
                !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)
              )
                throw new Error("Inserisci nome, cognome ed email validi.");
              if (
                current.students.some((s) => s.email.toLowerCase() === address)
              )
                throw new Error("Esiste già uno studente con questa email.");
              if (
                !tierIds.length ||
                tierIds.some(
                  (id) =>
                    !current.tiers.some((t) => t.id === id && !t.archived),
                )
              )
                throw new Error("Seleziona un tier disponibile.");
              return {
                ...current,
                students: [
                  {
                    id,
                    firstName: first,
                    lastName: last,
                    email: address,
                    phone,
                    coach,

                    status: "active",
                    tierId: tierIds[0]!,
                    tierIds,
                    joinedAt,
                    properties: { ...properties },
                  },
                  ...current.students,
                ],
              };
            });
            if (giveAccess) {
              setCreated({ id, name: `${first} ${last}` });
              return;
            }
            saved?.(id, false);
            close();
          } catch (err) {
            setError(
              err instanceof Error ? err.message : "Salvataggio non riuscito",
            );
          }
        }}
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Nome *">
            <input
              className={control}
              required
              autoComplete="off"
              value={firstName}
              onChange={(e) => setFirstName(e.target.value)}
            />
          </Field>
          <Field label="Cognome *">
            <input
              className={control}
              required
              autoComplete="off"
              value={lastName}
              onChange={(e) => setLastName(e.target.value)}
            />
          </Field>
        </div>
        <Field label="Email *">
          <input
            className={control}
            required
            type="email"
            autoComplete="off"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </Field>
        <PhoneField value={phone} onChange={setPhone} />
        <CoachSelect value={coach} onChange={setCoach} />
        <TierPicker tiers={state.tiers} value={tierIds} onChange={setTierIds} />
        {shownProperties.map((p) => (
          <PropertyField
            key={p.id}
            property={p}
            value={properties[p.id]}
            onChange={(v) => setProperties((d) => ({ ...d, [p.id]: v }))}
          />
        ))}
        {remote && (
          <fieldset className="space-y-3 rounded-lg border p-4">
            <legend className="px-1 text-xs font-medium">
              Accesso all’area studente
            </legend>
            <RadioChoiceGroup
              label="Accesso all’area studente"
              name="student-access"
              options={[recordOnly, recordWithAccess]}
              value={accessChoice}
              onChange={setAccessChoice}
            />
            <p className="text-xs leading-5 text-muted-foreground">
              {giveAccess
                ? "Dopo la creazione prepari il link personale o l’invito via email."
                : "Lo studente non potrà accedere. Potrai invitarlo in seguito dalla scheda."}
            </p>
          </fieldset>
        )}
        <FormError message={error} />
        <div className="crm-form-actions">
          <EditorCancel />
          <Button type="submit">
            {giveAccess ? "Crea e prepara l’accesso" : "Crea studente"}
          </Button>
        </div>
      </form>
    </Editor>
  );
}

/** Fields with a place of their own in the form; the others keep their group. */
const knownProperties = new Set([
  birthDatePropertyId,
  "nome-confidenziale",
  studentVenuePropertyId,
]);

/** A card of the form: what it is about on the left, its fields on the right. */
function FormSection({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: ReactNode;
}) {
  return (
    <section className="@container rounded-2xl border bg-card p-4 sm:p-6">
      <div className="grid gap-5 @3xl:grid-cols-[220px_minmax(0,1fr)] @3xl:gap-8">
        <div>
          <h2 className="text-base font-semibold">{title}</h2>
          {description && (
            <p className="mt-1 text-[13px] leading-5 text-muted-foreground">
              {description}
            </p>
          )}
        </div>
        <div className="@container min-w-0">
          <div className="grid items-start gap-x-4 gap-y-5 @lg:grid-cols-2">
            {children}
          </div>
        </div>
      </div>
    </section>
  );
}

/** Shown only when there is something to save. */
function SaveBar({ disabled }: { disabled?: boolean }) {
  if (!useEditorDirty()) return null;
  return (
    <div className="crm-form-actions items-center">
      <p className="mr-auto px-2 text-sm text-muted-foreground max-sm:hidden">
        Modifiche non salvate
      </p>
      <EditorCancel />
      <Button type="submit" disabled={disabled}>
        Salva modifiche
      </Button>
    </div>
  );
}

export function StudentEditor({
  student,
  close,
  saved,
}: {
  student: CrmStudent;
  close: () => void;
  saved: () => void;
}) {
  const state = useCrm();
  const [draft, setDraft] = useState<CrmStudent>(() => ({
    ...student,
    properties: { ...student.properties },
  }));
  const [baseRevision] = useState(student.revision ?? 0);
  const [error, setError] = useState("");
  const set = <K extends keyof CrmStudent>(key: K, value: CrmStudent[K]) =>
    setDraft((d) => ({ ...d, [key]: value }));
  const properties = state.properties.filter((p) => !p.archived);
  const propertyField = (id: string) => {
    const property = properties.find((p) => p.id === id);
    return property ? (
      <PropertyField
        property={property}
        value={draft.properties[id]}
        onChange={(v) =>
          setDraft((d) => ({
            ...d,
            properties: { ...d.properties, [id]: v },
          }))
        }
      />
    ) : null;
  };
  const otherProperties = properties.filter((p) => !knownProperties.has(p.id));
  return (
    <Editor
      inline
      plain
      title="Dati dello studente"
      description=""
      close={close}
    >
      <form
        className="crm-editor-form"
        onSubmit={async (e) => {
          e.preventDefault();
          try {
            const item = {
              ...draft,
              firstName: draft.firstName.trim(),
              lastName: draft.lastName.trim(),
              email: draft.email.trim().toLowerCase(),
              coach: draft.coach.trim(),
            };
            await updateCrm((current) => {
              const latest = current.students.find((s) => s.id === item.id);
              if (!latest || (latest.revision ?? 0) !== baseRevision)
                throw new Error(
                  "Questa scheda è stata modificata altrove. Annulla le modifiche per caricare la versione aggiornata.",
                );
              if (student.archived)
                throw new Error(
                  "Ripristina lo studente prima di modificarne la scheda.",
                );
              if (
                !item.firstName ||
                !item.lastName ||
                !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(item.email)
              )
                throw new Error("Inserisci nome, cognome ed email validi.");
              if (
                current.students.some(
                  (s) =>
                    s.id !== item.id && s.email.toLowerCase() === item.email,
                )
              )
                throw new Error("Esiste già uno studente con questa email.");
              if (
                !studentTierIds(item).length ||
                studentTierIds(item).some(
                  (id) =>
                    !current.tiers.some((t) => t.id === id && !t.archived),
                )
              )
                throw new Error("Seleziona almeno un tier disponibile.");
              for (const p of current.properties.filter((p) => !p.archived))
                if (!validPropertyValue(p, item.properties[p.id]))
                  throw new Error(
                    `Controlla la proprietà “${p.name}”: valore mancante o non valido.`,
                  );
              return {
                ...current,
                students: current.students.map((s) =>
                  s.id === item.id ? item : s,
                ),
              };
            });
            saved();
          } catch (err) {
            setError(
              err instanceof Error ? err.message : "Salvataggio non riuscito",
            );
          }
        }}
      >
        <FormSection
          title="Anagrafica"
          description={`Aggiunto il ${formatDate(student.joinedAt)}`}
        >
          <Field label="Nome *">
            <input
              className={control}
              required
              value={draft.firstName}
              onChange={(e) => set("firstName", e.target.value)}
            />
          </Field>
          <Field label="Cognome *">
            <input
              className={control}
              required
              value={draft.lastName}
              onChange={(e) => set("lastName", e.target.value)}
            />
          </Field>
          {propertyField(birthDatePropertyId)}
          {propertyField("nome-confidenziale")}
        </FormSection>
        <FormSection
          title="Contatti"
          description="L’email è anche quella con cui lo studente accede."
        >
          <div className="@lg:col-span-2">
            <Field
              label="Email *"
              hint={
                student.access
                  ? "Collegata all’account personale: non si può cambiare da qui."
                  : undefined
              }
            >
              <input
                className={control}
                required
                type="email"
                value={draft.email}
                readOnly={Boolean(student.access)}
                onChange={(e) => set("email", e.target.value)}
              />
            </Field>
          </div>
          <div className="@lg:col-span-2">
            <PhoneField
              value={draft.phone ?? ""}
              onChange={(v) => set("phone", v)}
            />
          </div>
        </FormSection>
        <FormSection
          title="Percorso"
          description="I servizi decidono cosa vede lo studente nella sua area."
        >
          <div className="@lg:col-span-2">
            <TierPicker
              tiers={state.tiers}
              value={studentTierIds(draft)}
              onChange={(ids) =>
                setDraft((d) => ({ ...d, tierId: ids[0] ?? "", tierIds: ids }))
              }
            />
          </div>
          <CoachSelect value={draft.coach} onChange={(v) => set("coach", v)} />
          {propertyField(studentVenuePropertyId)}
        </FormSection>
        {[...new Set(otherProperties.map((p) => p.group))].map((group) => (
          <FormSection key={group} title={group}>
            {otherProperties
              .filter((p) => p.group === group)
              .map((p) => (
                <div
                  key={p.id}
                  className={
                    ["textarea", "multiselect", "radio"].includes(p.type)
                      ? "@lg:col-span-2"
                      : undefined
                  }
                >
                  {propertyField(p.id)}
                </div>
              ))}
          </FormSection>
        ))}
        <FormError message={error} />
        <SaveBar disabled={student.archived} />
      </form>
    </Editor>
  );
}
