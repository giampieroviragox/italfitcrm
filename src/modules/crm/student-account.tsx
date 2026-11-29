"use client";
import Link from "next/link";
import { useId, useRef, useState } from "react";
import { Camera, KeyRound, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DatePicker } from "@/components/ui/date-time-picker";
import { cn } from "@/lib/utils";
import { getInitials } from "@/lib/format";
import { maxPhotoBytes, photoSize, photoSrc } from "./student-photo";
import type { StudentPortalData } from "./student-portal-model";
import { minBirthDate } from "./student-birth-date";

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
  const field = (label: string, value: string) => (
    <div className="min-w-0 py-3">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 truncate text-[15px] font-medium">
        {value || "—"}
      </dd>
    </div>
  );
  return (
    <div className="grid max-w-2xl gap-4">
      <section
        aria-labelledby="photo-title"
        className="flex flex-wrap items-center gap-5 rounded-3xl border bg-card p-5 sm:p-7"
      >
        <StudentAvatar
          student={student}
          className="size-24 border border-input bg-muted text-2xl"
        />
        <div className="min-w-0 flex-1 basis-48">
          <h2 id="photo-title" className="text-lg font-semibold">
            Foto profilo
          </h2>
          <div className="mt-3 flex flex-wrap gap-2">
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
            <Button
              type="button"
              className="rounded-full"
              disabled={busy}
              onClick={() => input.current?.click()}
            >
              <Camera />
              {busy
                ? "Salvataggio…"
                : student.photo
                  ? "Cambia foto"
                  : "Carica foto"}
            </Button>
            {student.photo && (
              <Button
                type="button"
                variant="outline"
                className="rounded-full"
                disabled={busy}
                onClick={() => void run(() => onPhoto(null))}
              >
                <Trash2 />
                Rimuovi
              </Button>
            )}
          </div>
          {error && (
            <p role="alert" className="mt-2 text-sm text-destructive">
              {error}
            </p>
          )}
        </div>
      </section>
      <section
        aria-labelledby="account-title"
        className="rounded-3xl border bg-card p-5 sm:p-7"
      >
        <h2 id="account-title" className="text-lg font-semibold">
          I tuoi dati
        </h2>
        <dl className="mt-1 divide-y">
          {field("Nome", student.firstName)}
          {field("Cognome", student.lastName)}
          {field("Email", student.email ?? "")}
          {student.birthDate !== undefined && (
            <BirthDateField value={student.birthDate} onSave={onBirthDate} />
          )}
        </dl>
        <p className="mt-2 text-xs leading-5 text-muted-foreground">
          Nome, cognome ed email li gestisce il team: se sono da correggere,
          scrivi al tuo coach. La data di nascita puoi aggiornarla tu.
        </p>
        <Button asChild variant="outline" className="mt-4 rounded-full">
          <Link href="/imposta-password">
            <KeyRound />
            Cambia password
          </Link>
        </Button>
      </section>
    </div>
  );
}

/** Birth date with the custom picker: saved as soon as a day is chosen. */
function BirthDateField({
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
  return (
    <div className="min-w-0 py-3">
      <dt>
        <label htmlFor={id} className="text-xs text-muted-foreground">
          Data di nascita
        </label>
      </dt>
      <dd className="mt-1.5 max-w-xs">
        <DatePicker
          id={id}
          value={value}
          min={minBirthDate}
          max={today}
          years={[Number(minBirthDate.slice(0, 4)), Number(today.slice(0, 4))]}
          placeholder="Scegli la data"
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
        {error && (
          <p role="alert" className="mt-1.5 text-sm text-destructive">
            {error}
          </p>
        )}
      </dd>
    </div>
  );
}
