"use client";
import Link from "next/link";
import {
  Cake,
  Mail,
  MapPin,
  MessageCircle,
  Phone,
  UserRound,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { getInitials } from "@/lib/format";
import { StudentTierBadges } from "@/modules/students/components/tier-badge";
import { useChatInbox } from "./chat-provider";
import type { CrmStudent } from "./model";
import { chatPath } from "./staff-chat";
import { useCan, useCrm } from "./store";
import { studentAccessEnabled, studentAccessLabel } from "./student-access";
import { StudentAccessControl } from "./student-access-control";
import { ageOn, birthDatePropertyId, formatAge } from "./student-age";
import { coachName } from "./student-coach";
import { photoSrc } from "./student-photo";
import { studentVenuePropertyId } from "./training-venues";

/** Who the student is and how to reach them, above every section. */
export function StudentProfileHeader({ student }: { student: CrmStudent }) {
  const state = useCrm();
  const can = useCan();
  const chatEnabled = useChatInbox().enabled;
  const src = photoSrc(student);
  const age = ageOn(student.properties[birthDatePropertyId]);
  const venue = student.properties[studentVenuePropertyId];
  const link =
    "inline-flex min-h-8 min-w-0 items-center gap-1.5 underline-offset-4 hover:text-foreground hover:underline";
  return (
    <header className="mb-5 rounded-2xl border bg-card p-4 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex min-w-0 items-center gap-4">
          <span
            aria-hidden
            className="flex size-14 shrink-0 items-center justify-center overflow-hidden rounded-full bg-foreground/[.07] text-base font-medium text-foreground/80 sm:size-16"
          >
            {src ? (
              // eslint-disable-next-line @next/next/no-img-element -- private, access-checked route
              <img src={src} alt="" className="size-full object-cover" />
            ) : (
              getInitials(student.firstName, student.lastName)
            )}
          </span>
          <div className="min-w-0 space-y-1.5">
            <h1 className="text-xl leading-tight font-semibold tracking-[-0.02em] break-words sm:text-2xl">
              {student.firstName} {student.lastName}
            </h1>
            <div className="flex flex-wrap items-center gap-1.5">
              <StudentTierBadges student={student} tiers={state.tiers} />
              <span className="inline-flex h-6 items-center gap-1.5 rounded-full border px-2.5 text-xs text-muted-foreground">
                <span
                  aria-hidden
                  className={`size-1.5 rounded-full ${studentAccessEnabled(student) ? "bg-emerald-500" : "bg-neutral-300"}`}
                />
                {studentAccessLabel(student)}
              </span>
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {chatEnabled && can("students.private") && !student.archived && (
            <Button asChild variant="outline">
              <Link href={chatPath(student.id)}>
                <MessageCircle aria-hidden />
                Chat
              </Link>
            </Button>
          )}
          {can("students.edit") && <StudentAccessControl student={student} />}
        </div>
      </div>
      <ul className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-1 border-t pt-3 text-sm text-muted-foreground">
        {student.email && (
          <li className="min-w-0">
            <a href={`mailto:${student.email}`} className={link}>
              <Mail className="size-3.5 shrink-0" aria-hidden />
              <span className="truncate">{student.email}</span>
            </a>
          </li>
        )}
        {student.phone && (
          <li>
            <a
              href={`tel:${student.phone.replace(/\s/g, "")}`}
              className={link}
            >
              <Phone className="size-3.5 shrink-0" aria-hidden />
              {student.phone}
            </a>
          </li>
        )}
        <li className="inline-flex min-h-8 items-center gap-1.5">
          <UserRound className="size-3.5 shrink-0" aria-hidden />
          Coach {coachName(student.coach)}
        </li>
        {age !== null && (
          <li className="inline-flex min-h-8 items-center gap-1.5">
            <Cake className="size-3.5 shrink-0" aria-hidden />
            {formatAge(age)}
          </li>
        )}
        {typeof venue === "string" && venue && (
          <li className="inline-flex min-h-8 items-center gap-1.5">
            <MapPin className="size-3.5 shrink-0" aria-hidden />
            {venue}
          </li>
        )}
      </ul>
    </header>
  );
}
