import Image from "next/image";
import { cn } from "@/lib/utils";

/** Photos of the header, with the point to keep in view at each size. */
const shots = [
  {
    src: "/programs/corsa.webp",
    focus: "object-[88%_20%] @2xl:object-[50%_24%]",
  },
  {
    src: "/programs/forza.webp",
    focus: "object-[54%_12%] @2xl:object-[50%_14%]",
  },
  {
    src: "/programs/hyrox.webp",
    focus: "object-[16%_12%] @2xl:object-[50%_20%]",
  },
];

export type HeroWeek = { week: number; completed: number; total: number };

/** Three slanted photos: the cut is as wide as `--cut`, the card shows between. */
function Shots() {
  return (
    <div
      aria-hidden
      className="-mx-4 flex h-[13.25rem] [--cut:22px] @2xl:-mx-[34px] @2xl:h-[16.75rem] @2xl:[--cut:44px]"
    >
      {shots.map(({ src, focus }) => (
        <span
          key={src}
          className="relative -mx-2 block min-w-0 flex-1 bg-muted [clip-path:polygon(var(--cut)_0,100%_0,calc(100%-var(--cut))_100%,0_100%)] @2xl:-mx-[17px]"
        >
          <Image
            src={src}
            alt=""
            fill
            loading="eager"
            sizes="(max-width: 700px) 38vw, 400px"
            className={cn("object-cover", focus)}
          />
        </span>
      ))}
    </div>
  );
}

/** Header of a plan: photos, title and dates, progress week by week. */
export function PlanHero({
  title,
  period,
  program,
  goal,
  weeks,
}: {
  title: string;
  /** Dates of the cycle and place in the package. */
  period: string;
  /** Guided programs: name, block and level. */
  program?: string;
  goal?: string;
  /** Required sessions per week; without it the progress is hidden. */
  weeks?: HeroWeek[];
}) {
  const completed = weeks?.reduce((sum, w) => sum + w.completed, 0) ?? 0;
  const total = weeks?.reduce((sum, w) => sum + w.total, 0) ?? 0;
  const percent = total ? Math.round((completed / total) * 100) : 0;
  return (
    <div className="@container overflow-hidden rounded-3xl border bg-card motion-safe:animate-in motion-safe:fade-in-0 motion-safe:duration-500">
      <Shots />
      <div
        className={cn(
          "grid gap-5 p-5 @2xl:items-end @2xl:gap-10 @2xl:px-8 @2xl:pt-6 @2xl:pb-8",
          weeks && "@2xl:grid-cols-[minmax(0,1fr)_minmax(14rem,32%)]",
        )}
      >
        <div className="min-w-0">
          <p className="mb-2 text-sm font-medium text-muted-foreground first-letter:uppercase">
            {period}
          </p>
          <h2 className="text-pretty text-[2.1rem] leading-[1.04] font-bold tracking-[-0.045em] break-words @2xl:text-[2.85rem]">
            {title}
          </h2>
          {program && (
            <p className="mt-2 text-sm font-medium text-muted-foreground">
              {program}
            </p>
          )}
          {goal && (
            <p className="mt-2 max-w-xl text-sm leading-relaxed text-muted-foreground">
              {goal}
            </p>
          )}
        </div>
        {weeks && (
          <div>
            <div className="flex flex-wrap items-baseline justify-between gap-x-3">
              <span className="text-[13px] text-muted-foreground">
                {completed} di {total} completati
              </span>
              <span className="text-[1.75rem] leading-none font-bold tracking-tight tabular-nums @2xl:text-[2rem]">
                {percent}%
              </span>
            </div>
            <div
              className="mt-2.5 grid gap-1.5"
              style={{
                gridTemplateColumns: `repeat(${weeks.length}, minmax(0, 1fr))`,
              }}
              role="progressbar"
              aria-label="Avanzamento del programma"
              aria-valuenow={percent}
              aria-valuemin={0}
              aria-valuemax={100}
            >
              {weeks.map((week) => (
                <div key={week.week} className="min-w-0">
                  <div className="h-2 overflow-hidden rounded-full bg-foreground/12">
                    <div
                      className="h-full rounded-full bg-primary transition-[width] duration-300"
                      style={{
                        width: `${week.total ? (week.completed / week.total) * 100 : 0}%`,
                      }}
                    />
                  </div>
                  {/* Longer blocks have no room for the names. */}
                  {weeks.length > 1 && weeks.length <= 4 && (
                    <p className="mt-1.5 text-xs text-muted-foreground">
                      Week {week.week}
                    </p>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
