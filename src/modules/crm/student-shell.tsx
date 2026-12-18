"use client";
import Link from "next/link";
import {
  CalendarDays,
  CircleUser,
  ClipboardList,
  Dumbbell,
  Home,
  Layers,
  MessageCircle,
  Receipt,
  TrendingUp,
} from "lucide-react";
import { Brand } from "@/components/brand";
import { ThemeToggle } from "@/components/theme-toggle";
import "./student-area.css";
import { cn } from "@/lib/utils";
import type { StudentView } from "./student-home";

export interface StudentNavItem {
  view: StudentView;
  label: string;
}
const icons = {
  home: Home,
  piano: Dumbbell,
  programma: Layers,
  progressi: TrendingUp,
  prenotazioni: CalendarDays,
  pagamenti: Receipt,
  profilo: CircleUser,
  chat: MessageCircle,
  questionario: ClipboardList,
};
export const studentPaths = {
  home: "/area-studente",
  piano: "/area-studente/piano",
  programma: "/area-studente/programma-guidato",
  progressi: "/area-studente/progressi",
  prenotazioni: "/area-studente/prenotazioni",
  pagamenti: "/area-studente/pagamenti",
  profilo: "/area-studente/profilo",
  chat: "/area-studente/chat",
  questionario: "/area-studente/questionario",
};
const paths = studentPaths;

/** Student area frame: top navigation on desktop, tab bar on phones. */
export function StudentShell({
  view,
  items,
  actions,
  children,
}: {
  view: StudentView;
  items: StudentNavItem[];
  actions?: React.ReactNode;
  children: React.ReactNode;
}) {
  const href = (item: StudentNavItem) => paths[item.view];
  // On phones the chat takes the whole screen, with its own header: no
  // app header and no tab bar, like a messaging app.
  const immersive = view === "chat";
  // Six sections do not fit in the header of a tablet: the tab bar stays.
  const many = items.length > 5;
  return (
    <div className="student-area min-h-dvh min-w-0 bg-background">
      <header
        className={cn(
          "sticky top-0 z-20 border-b bg-background/90 backdrop-blur-md",
          immersive && "hidden sm:block",
        )}
      >
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-6 px-5 sm:h-[72px] sm:px-8">
          <Link href={paths.home} aria-label="Team Italfit, Home">
            <Brand className="[&>span:first-child]:ring-foreground/15" />
          </Link>
          <nav
            aria-label="Area studente"
            className={cn(
              "absolute left-1/2 hidden -translate-x-1/2 items-center gap-1 rounded-full border bg-card p-1",
              many ? "lg:flex" : "sm:flex",
            )}
          >
            {items.map((item) => (
              <Link
                key={item.view}
                href={href(item)}
                aria-current={item.view === view ? "page" : undefined}
                className={cn(
                  "flex h-9 items-center rounded-full px-3 text-sm font-semibold whitespace-nowrap transition-colors xl:px-4",
                  item.view === view
                    ? "bg-muted text-foreground"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {item.label}
              </Link>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-2">
            <ThemeToggle className="size-11 rounded-full border border-input bg-card [&_svg]:size-[18px]" />
            {actions}
          </div>
        </div>
      </header>
      <main
        className={cn(
          "mx-auto min-w-0 max-w-6xl px-4 pt-6 pb-[calc(5.5rem+env(safe-area-inset-bottom))] sm:px-8 sm:pt-9",
          many ? "lg:pb-14" : "sm:pb-14",
        )}
      >
        {children}
      </main>
      {items.length > 1 && !immersive && (
        <nav
          aria-label="Area studente"
          className={cn(
            "fixed inset-x-0 bottom-0 z-20 grid border-t bg-card/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md",
            many ? "lg:hidden" : "sm:hidden",
          )}
          style={{ gridTemplateColumns: `repeat(${items.length}, 1fr)` }}
        >
          {items.map((item) => {
            const Icon = icons[item.view];
            return (
              <Link
                key={item.view}
                href={href(item)}
                aria-current={item.view === view ? "page" : undefined}
                className={cn(
                  "flex h-[62px] flex-col items-center justify-center gap-0.5 text-[11px] font-semibold",
                  item.view === view
                    ? "text-[var(--workspace-accent)]"
                    : "text-muted-foreground",
                )}
              >
                <span
                  className={cn(
                    "rounded-full px-3 py-1",
                    item.view === view && "bg-muted",
                  )}
                >
                  <Icon className="size-[18px]" strokeWidth={1.8} aria-hidden />
                </span>
                {item.label}
              </Link>
            );
          })}
        </nav>
      )}
    </div>
  );
}

export function studentNavItems(
  services: {
    plans: boolean;
    lessons: boolean;
    coaching?: boolean;
    guided?: boolean;
  },
  hasBookings: boolean,
  hasPayments: boolean,
): StudentNavItem[] {
  return [
    { view: "home", label: "Home" },
    ...((services.coaching ?? services.plans)
      ? [{ view: "piano" as const, label: "Coaching" }]
      : []),
    ...((services.guided ?? services.plans)
      ? [{ view: "programma" as const, label: "Programma" }]
      : []),
    ...(services.plans
      ? [{ view: "progressi" as const, label: "Progressi" }]
      : []),
    ...(services.lessons || hasBookings
      ? [{ view: "prenotazioni" as const, label: "In sede" }]
      : []),
    ...(hasPayments
      ? [{ view: "pagamenti" as const, label: "Pagamenti" }]
      : []),
  ];
}
