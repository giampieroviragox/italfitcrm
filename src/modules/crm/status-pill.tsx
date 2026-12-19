import { cn } from "@/lib/utils";

const tones = {
  sky: "bg-sky-500/10 text-sky-800 dark:text-sky-300",
  green: "bg-emerald-500/10 text-emerald-800 dark:text-emerald-300",
  amber: "bg-amber-500/10 text-amber-900 dark:text-amber-200",
  muted: "bg-muted text-muted-foreground",
};
export type PillTone = keyof typeof tones;

/** The small colored state of a client, in Coaching online and guided programs. */
export function StatusPill({
  tone,
  children,
}: {
  tone: PillTone;
  children: React.ReactNode;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap",
        tones[tone],
      )}
    >
      {children}
    </span>
  );
}
