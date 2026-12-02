import type { WorkoutExercise, WorkoutSession } from "./fitness-model.ts";

/** Present legacy preparation without rewriting assigned plan snapshots. */
export function warmupExercises(
  session: Pick<WorkoutSession, "warmup" | "preparation">,
): WorkoutExercise[] {
  if (session.warmup?.length) return session.warmup;
  return (session.preparation ?? "")
    .split(/\r?\n/)
    .map((line) => line.trim().replace(/^(?:[-–•*]|\d{1,2}[.)])\s+/u, ""))
    .filter(Boolean)
    .map((line, index) => {
      const suffix = /^(.+?)(?:\s*:\s*|\s+[–—-]\s+)(\d.*)$/u.exec(line);
      const prefix =
        /^(\d+\s*(?:[x×]\s*\d+(?:[–-]\d+)?|(?:min(?:uti)?|s(?:ec(?:ondi)?)?|km|m)\b))\s+(.+)$/iu.exec(
          line,
        );
      return {
        id: `warmup-${index}`,
        name: suffix?.[1] ?? prefix?.[2] ?? line,
        reps: suffix?.[2] ?? prefix?.[1] ?? "",
        sets: 1,
        restSeconds: 0,
        notes: "",
      };
    });
}
