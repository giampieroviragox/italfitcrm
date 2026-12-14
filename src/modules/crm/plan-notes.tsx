"use client";
import Image from "next/image";
import { useId, useState, useRef, useEffect, type ReactNode } from "react";
import {
  BookOpen,
  ChevronDown,
  ChevronRight,
  Flag,
  Gauge,
  Wind,
} from "lucide-react";
import type { StudentCoach } from "./student-coach";
import type { WorkoutProgram, WorkoutSession } from "./fitness-model";
import { programSections } from "./program-sections";
import { planGlossary } from "./plan-glossary";
import { relativePace } from "./progress-records";

export function CoachNote({
  text,
  coach,
}: {
  text: string;
  coach?: StudentCoach;
}) {
  const [expanded, setExpanded] = useState(false),
    [failedImage, setFailedImage] = useState("");
  const id = useId();
  const textRef = useRef<HTMLParagraphElement>(null);
  const [canExpand, setCanExpand] = useState(text.length > 220);
  useEffect(() => {
    if (expanded || !textRef.current) return;
    const element = textRef.current;
    const measure = () =>
      setCanExpand(element.scrollHeight > element.clientHeight + 1);
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    const frame = requestAnimationFrame(measure);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [expanded, text]);
  const initials = coach?.name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((s) => s[0])
    .join("");
  return (
    <section
      className="rounded-3xl border bg-card p-4 sm:p-5"
      aria-label="Messaggio del coach"
    >
      <div className="mb-3 flex items-center gap-3">
        <span className="relative flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-full bg-muted text-xs font-bold text-[var(--workspace-accent)]">
          {coach?.avatarUrl && failedImage !== coach.avatarUrl ? (
            <Image
              src={coach.avatarUrl}
              alt=""
              width={36}
              height={36}
              unoptimized
              className="size-full object-cover"
              onError={() => setFailedImage(coach.avatarUrl!)}
            />
          ) : (
            initials || (
              <Image
                src="/brand/team-italfit.svg"
                alt=""
                width={22}
                height={22}
              />
            )
          )}
        </span>
        <div className="min-w-0">
          <h3 className="text-sm font-semibold">Dal tuo coach</h3>
          <p className="truncate text-xs text-muted-foreground">
            {coach?.name ?? "Team Italfit"}
          </p>
        </div>
      </div>
      <p
        ref={textRef}
        id={id}
        className={`${expanded ? "" : "line-clamp-5"} whitespace-pre-line text-sm leading-6 text-muted-foreground`}
      >
        {text}
      </p>
      {canExpand && (
        <button
          type="button"
          aria-expanded={expanded}
          aria-controls={id}
          className="mt-1 inline-flex min-h-11 items-center gap-1 text-[13px] font-semibold text-[var(--workspace-accent)]"
          onClick={() => setExpanded((v) => !v)}
        >
          {expanded ? "Leggi di meno" : "Leggi di più"}
          <ChevronRight
            className={`size-4 transition-transform ${expanded ? "-rotate-90" : "rotate-90"}`}
          />
        </button>
      )}
    </section>
  );
}
export function RecoveryNote({
  title,
  text,
}: {
  title: string;
  text?: string;
}) {
  if (!text) return null;
  const lines = text.split("\n").filter((s) => s.trim());
  return (
    <section className="rounded-xl bg-muted px-4 py-3.5">
      <h4 className="mb-1 flex items-center gap-2 text-sm font-medium">
        <Wind className="size-4 text-muted-foreground" strokeWidth={1.75} />
        {title}
      </h4>
      <div className="space-y-1">
        {lines.map((line, i) => (
          <p key={i} className="text-sm leading-6 text-muted-foreground">
            {line.replace(/^[•]\s*/, "")}
          </p>
        ))}
      </div>
    </section>
  );
}
/** One dropdown of the program details. */
function DetailsCard({
  title,
  icon,
  children,
}: {
  title: string;
  icon: ReactNode;
  children: ReactNode;
}) {
  return (
    <details className="group overflow-hidden rounded-2xl border bg-card">
      <summary className="flex min-h-12 cursor-pointer list-none items-center gap-3 px-4 py-3 [&::-webkit-details-marker]:hidden">
        <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-foreground/[.045] text-muted-foreground">
          {icon}
        </span>
        <span className="min-w-0 flex-1 text-sm font-medium break-words">
          {title}
        </span>
        <ChevronDown
          aria-hidden
          className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180"
        />
      </summary>
      <div className="border-t">{children}</div>
    </details>
  );
}

/**
 * Program details as dropdowns: pace zones, then each titled part of the
 * program indications and of a guided block's intro (methods, weekly split…).
 */
export function ProgramDetails({
  program,
  intro,
  sessions = [],
  p3k,
}: {
  program?: WorkoutProgram;
  intro?: string;
  /** Sessions of the plan, to build the legend of the terms it uses. */
  sessions?: WorkoutSession[];
  /** The student's 3 km pace (s/km), for zones written as «P3K + 30″». */
  p3k?: number;
}) {
  const zones = program?.paceZones ?? [];
  const sections = [
    ...programSections(program?.guidance, "Indicazioni del percorso"),
    ...programSections(intro, "Indicazioni del programma"),
  ];
  const glossary = planGlossary(program, intro, sessions);
  if (!zones.length && !sections.length && !glossary.length) return null;
  return (
    <section aria-label="Dettagli del programma" className="space-y-2">
      {zones.length > 0 && (
        <DetailsCard
          title="Zone di passo"
          icon={<Gauge className="size-4" strokeWidth={1.75} />}
        >
          <dl className="grid grid-cols-2 gap-px bg-border">
            {zones.map((zone, i) => (
              <div
                key={`${zone.name}-${i}`}
                className="min-w-0 bg-background px-4 py-3"
              >
                <dt className="flex items-start gap-2 text-xs leading-5 text-muted-foreground">
                  <span
                    className="mt-1.5 size-1.5 shrink-0 rounded-full bg-foreground"
                    style={{ opacity: Math.min(1, 0.25 + i * 0.15) }}
                  />
                  {zone.name}
                </dt>
                <dd className="text-base font-semibold text-[var(--workspace-accent)] tabular-nums">
                  {zone.pace}
                </dd>
                {relativePace(zone.pace, p3k) && (
                  <dd className="text-xs text-muted-foreground tabular-nums">
                    Per te ≈ {relativePace(zone.pace, p3k)}
                  </dd>
                )}
              </div>
            ))}
          </dl>
        </DetailsCard>
      )}
      {sections.map((section, i) => (
        <DetailsCard
          key={`${section.title}-${i}`}
          title={section.title}
          icon={<Flag className="size-4" strokeWidth={1.75} />}
        >
          <p className="px-4 py-3.5 whitespace-pre-line text-sm leading-6 break-words text-muted-foreground">
            {section.text}
          </p>
        </DetailsCard>
      ))}
      {glossary.length > 0 && (
        <DetailsCard
          title="Legenda"
          icon={<BookOpen className="size-4" strokeWidth={1.75} />}
        >
          <dl className="divide-y">
            {glossary.map((item) => (
              <div key={item.term} className="px-4 py-3">
                <dt className="text-sm font-semibold">{item.term}</dt>
                <dd className="mt-0.5 text-sm leading-6 text-muted-foreground">
                  {item.meaning}
                </dd>
              </div>
            ))}
          </dl>
        </DetailsCard>
      )}
    </section>
  );
}
