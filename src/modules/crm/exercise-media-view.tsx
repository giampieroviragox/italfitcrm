"use client";

import { ArrowUpRight, Images } from "lucide-react";
import {
  googleImagesUrl,
  isStructuralLabel,
  movements,
  youtubeSearchUrl,
} from "./exercise-media";

const linkClass =
  "inline-flex min-h-9 items-center gap-1 text-sm font-medium underline underline-offset-4 hover:text-foreground text-muted-foreground";

function searchable(name: string) {
  return Boolean(name.trim()) && !isStructuralLabel(name);
}

export function CoachExerciseVideo({ url }: { url?: string }) {
  if (!url || !/^https?:\/\//.test(url)) return null;
  return (
    <a
      className={linkClass}
      href={url}
      target="_blank"
      rel="noopener noreferrer"
    >
      Video del coach
      <ArrowUpRight className="size-3.5" aria-hidden />
    </a>
  );
}

export function ExerciseLinks({
  name,
  videoUrl,
}: {
  name: string;
  videoUrl?: string;
}) {
  const search = searchable(name);
  return (
    <div className="mt-4 flex flex-wrap gap-x-4 empty:hidden">
      <CoachExerciseVideo url={videoUrl} />
      {search && (
        <>
          <a
            className={linkClass}
            href={googleImagesUrl(name)}
            target="_blank"
            rel="noopener noreferrer"
          >
            Immagini su Google
            <ArrowUpRight className="size-3.5" aria-hidden />
          </a>
          <a
            className={linkClass}
            href={youtubeSearchUrl(name)}
            target="_blank"
            rel="noopener noreferrer"
          >
            Video su YouTube
            <ArrowUpRight className="size-3.5" aria-hidden />
          </a>
        </>
      )}
    </div>
  );
}

export function ExerciseSearch({ name }: { name: string }) {
  if (!searchable(name)) return null;
  return (
    <a
      href={googleImagesUrl(name)}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={`Foto di ${name} su Google Immagini`}
      title="Guarda le foto dell’esercizio"
      className="grid size-11 shrink-0 place-items-center rounded-lg border bg-card text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-primary"
    >
      <Images className="size-5" aria-hidden />
    </a>
  );
}

export function ExerciseNameSuggestions({ id }: { id: string }) {
  return (
    <datalist id={id}>
      {movements.map((m) => (
        <option key={m.id} value={m.label} />
      ))}
    </datalist>
  );
}
