import { cn } from "@/lib/utils";
import { getInitials } from "@/lib/format";
import type { Student } from "@/types/domain";
import { photoSrc } from "@/modules/crm/student-photo";

const avatarColors = [
  "bg-foreground/[.07] text-foreground/80",
  "bg-indigo-500/10 text-indigo-900 dark:text-indigo-200",
  "bg-orange-500/10 text-orange-900 dark:text-orange-200",
  "bg-emerald-500/10 text-emerald-900 dark:text-emerald-200",
];

export function StudentIdentity({
  student,
  index = 0,
  large = false,
  showEmail = true,
}: {
  student: Student;
  index?: number;
  large?: boolean;
  showEmail?: boolean;
}) {
  const src = photoSrc(student);
  return (
    <span className="inline-flex max-w-full min-w-0 items-center gap-2.5">
      <span
        aria-hidden
        className={cn(
          "flex shrink-0 items-center justify-center overflow-hidden rounded-full text-[11px] font-medium",
          avatarColors[index % avatarColors.length],
          large ? "size-14 text-base" : "size-8",
        )}
      >
        {src ? (
          // eslint-disable-next-line @next/next/no-img-element -- private, access-checked route
          <img
            src={src}
            alt=""
            loading="lazy"
            className="size-full object-cover"
          />
        ) : (
          getInitials(student.firstName, student.lastName)
        )}
      </span>
      <span className="min-w-0">
        <span
          // The large identity is a profile's title: expose it as the page heading.
          {...(large ? { role: "heading", "aria-level": 1 } : {})}
          className={cn(
            "block truncate font-medium text-foreground",
            large ? "text-xl tracking-[-0.02em]" : "text-sm",
          )}
        >
          {`${student.firstName} ${student.lastName}`}
        </span>
        {showEmail && (
          <span className="block truncate text-xs text-muted-foreground">
            {student.email}
          </span>
        )}
      </span>
    </span>
  );
}
