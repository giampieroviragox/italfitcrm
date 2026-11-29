"use client";
import Link from "next/link";
import { useId, useRef, useState } from "react";
import {
  Cake,
  Camera,
  ChevronRight,
  KeyRound,
  LoaderCircle,
  Lock,
  Mail,
  Trash2,
  UserRound,
  type LucideIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { DatePicker } from "@/components/ui/date-time-picker";
import { cn } from "@/lib/utils";
import { getInitials } from "@/lib/format";
import { maxPhotoBytes, photoSize, photoSrc } from "./student-photo";
import type { StudentPortalData } from "./student-portal-model";
import { minBirthDate } from "./student-birth-date";
import { ageOn, formatAge } from "./student-age";

type ProfileStudent = StudentPortalData["student"];

/** The student's photo, or their initials when there is none. */
export function StudentAvatar({
  student,
  className,
}: {
  student: ProfileStudent;
  className?: string;
}) {
  const src = photoSrc(student);
  const [failed, setFailed] = useState("");
  return (
    <span
      className={cn(
        "relative flex shrink-0 items-center justify-center overflow-hidden rounded-full font-bold text-[var(--workspace-accent)]",
        className,
      )}
    >
      {src && failed !== src ? (
        // eslint-disable-next-line @next/next/no-img-element -- private, access-checked route
        <img
          src={src}
          alt=""
          className="size-full object-cover"
          onError={() => setFailed(src)}
        />
      ) : (
        getInitials(student.firstName, student.lastName)
      )}
    </span>
  );
}

/** Centre square, resized to a small JPEG, with the phone's orientation applied. */
async function squareJpeg(file: File) {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    throw new Error("Formato non supportato: scegli una foto JPG o PNG.");
  }
  const side = Math.min(bitmap.width, bitmap.height);
  const size = Math.min(photoSize, side);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Impossibile preparare la foto.");
  context.drawImage(
    bitmap,
    (bitmap.width - side) / 2,
    (bitmap.height - side) / 2,
    side,
    side,
    0,
    0,
    size,
    size,
  );
  bitmap.close();
  for (const quality of [0.86, 0.72, 0.55]) {
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", quality),
    );
    if (blob && blob.size <= maxPhotoBytes) return blob;
  }
  throw new Error("La foto è troppo grande. Scegline un’altra.");
}

/** A row of the account list: icon, label and value, locked when read-only. */
function AccountRow({
  icon: Icon,
  label,
  children,
  locked = false,
}: {
  icon: LucideIcon;
  label: React.ReactNode;
  children: React.ReactNode;
  locked?: boolean;
}) {
  return (
    <div className="flex min-h-16 items-center gap-3.5 px-4 py-3 sm:px-5">
      <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-foreground/[.06] text-muted-foreground">
        <Icon className="size-[18px]" strokeWidth={1.8} aria-hidden />
      </span>
      <div className="min-w-0 flex-1">
        <dt className="text-xs text-muted-foreground">{label}</dt>
        <dd className="mt-0.5 min-w-0 text-[15px] font-medium">{children}</dd>
      </div>
      {locked && (
        <Lock
          className="size-4 shrink-0 text-muted-foreground/70"
          aria-label="Non modificabile"
        />
      )}
    </div>
  );
}

export function StudentAccount({
  student,
  onPhoto,
  onBirthDate,
}: {
  student: ProfileStudent;
  /** Uploads the photo (or removes it with null); resolves to an error message. */
  onPhoto: (photo: Blob | null) => Promise<string>;
  /** Saves the birth date ("" clears it); resolves to an error message. */
  onBirthDate: (birthDate: string) => Promise<string>;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const run = async (task: () => Promise<string>) => {
    setBusy(true);
    setError("");
    try {
      setError(await task());
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const choose = () => input.current?.click();
  return (
    <div className="mx-auto grid max-w-xl gap-5">
      <section
        aria-label="Foto profilo"
        className="relative overflow-hidden rounded-3xl border bg-card px-5 pt-8 pb-6 text-center"
      >
        <div
          aria-hidden
          className="pointer-events-none absolute inset-x-0 top-0 h-36 bg-[radial-gradient(60%_100%_at_50%_0%,color-mix(in_oklab,var(--workspace-accent)_28%,transparent),transparent)]"
        />
        <div className="relative mx-auto w-fit">
          <button
            type="button"
            aria-label={
              student.photo ? "Cambia foto profilo" : "Carica foto profilo"
            }
            disabled={busy}
            onClick={choose}
            className="group block rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-4 focus-visible:ring-offset-card"
          >
            <StudentAvatar
              student={student}
              className={cn(
                "size-28 bg-muted text-3xl ring-4 ring-background transition-opacity sm:size-32",
                busy && "opacity-50",
              )}
            />
            <span className="absolute right-0.5 bottom-0.5 grid size-10 place-items-center rounded-full bg-primary text-primary-foreground ring-4 ring-card transition-transform group-hover:scale-105">
              {busy ? (
                <LoaderCircle className="size-[18px] animate-spin" />
              ) : (
                <Camera className="size-[18px]" />
              )}
            </span>
          </button>
        </div>
        <input
          ref={input}
          type="file"
          accept="image/*"
          className="sr-only"
          tabIndex={-1}
          aria-hidden
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (file) void run(async () => onPhoto(await squareJpeg(file)));
          }}
        />
        <h2 className="relative mt-4 text-2xl font-bold tracking-[-0.03em] break-words">
          {student.firstName} {student.lastName}
        </h2>
        {student.email && (
          <p className="relative mt-0.5 truncate text-sm text-muted-foreground">
            {student.email}
          </p>
        )}
        <div className="relative mt-4 flex flex-wrap justify-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="rounded-full"
            disabled={busy}
            onClick={choose}
          >
            {busy
              ? "Salvataggio…"
              : student.photo
                ? "Cambia foto"
                : "Aggiungi una foto"}
          </Button>
          {student.photo && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="rounded-full text-muted-foreground"
              disabled={busy}
              onClick={() => void run(() => onPhoto(null))}
            >
              <Trash2 />
              Rimuovi
            </Button>
          )}
        </div>
        {error && (
          <p role="alert" className="relative mt-3 text-sm text-destructive">
            {error}
          </p>
        )}
      </section>

      <section aria-labelledby="account-title">
        <h2
          id="account-title"
          className="mb-2 px-1 text-xs font-semibold tracking-wide text-muted-foreground uppercase"
        >
          I tuoi dati
        </h2>
        <dl className="divide-y overflow-hidden rounded-3xl border bg-card">
          <AccountRow icon={UserRound} label="Nome e cognome" locked>
            <span className="block truncate">
              {student.firstName} {student.lastName}
            </span>
          </AccountRow>
          <AccountRow icon={Mail} label="Email" locked>
            <span className="block truncate">{student.email || "—"}</span>
          </AccountRow>
          {student.birthDate !== undefined && (
            <BirthDateRow value={student.birthDate} onSave={onBirthDate} />
          )}
        </dl>
        <p className="mt-2 px-1 text-xs leading-5 text-muted-foreground">
          <Lock className="mr-1 inline size-3 align-[-1px]" aria-hidden />
          Nome ed email li gestisce il team: se sono da correggere, scrivi al
          tuo coach.
        </p>
      </section>

      <section aria-labelledby="security-title">
        <h2
          id="security-title"
          className="mb-2 px-1 text-xs font-semibold tracking-wide text-muted-foreground uppercase"
        >
          Sicurezza
        </h2>
        <Link
          href="/imposta-password"
          className="flex min-h-16 items-center gap-3.5 rounded-3xl border bg-card px-4 py-3 transition-colors hover:bg-muted sm:px-5"
        >
          <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-foreground/[.06] text-muted-foreground">
            <KeyRound className="size-[18px]" strokeWidth={1.8} aria-hidden />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-[15px] font-medium">
              Cambia password
            </span>
            <span className="block text-xs text-muted-foreground">
              Scegli una nuova password per accedere
            </span>
          </span>
          <ChevronRight
            className="size-4 shrink-0 text-muted-foreground"
            aria-hidden
          />
        </Link>
      </section>
    </div>
  );
}

/** Birth date with the custom picker: saved as soon as a day is chosen. */
function BirthDateRow({
  value,
  onSave,
}: {
  value: string;
  onSave: (birthDate: string) => Promise<string>;
}) {
  const id = useId();
  const [saving, setSaving] = useState(false),
    [error, setError] = useState("");
  const today = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Europe/Rome",
  }).format(new Date());
  const age = ageOn(value, today);
  return (
    <AccountRow
      icon={Cake}
      label={
        <label htmlFor={id}>
          Data di nascita
          {age !== null && <span className="ml-1">· {formatAge(age)}</span>}
        </label>
      }
    >
      <div className="mt-1 max-w-xs">
        <DatePicker
          id={id}
          value={value}
          min={minBirthDate}
          max={today}
          years={[Number(minBirthDate.slice(0, 4)), Number(today.slice(0, 4))]}
          placeholder="Aggiungi la data"
          disabled={saving}
          onChange={async (next) => {
            if (next === value) return;
            setSaving(true);
            setError("");
            try {
              setError(await onSave(next));
            } finally {
              setSaving(false);
            }
          }}
        />
      </div>
      {error && (
        <p role="alert" className="mt-1.5 text-sm font-normal text-destructive">
          {error}
        </p>
      )}
    </AccountRow>
  );
}
