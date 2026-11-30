"use client";

import { useEffect, useId, useState, type AriaAttributes } from "react";
import { Check, ChevronDown } from "lucide-react";
import { Popover } from "radix-ui";
import { cn } from "@/lib/utils";
import { normalize, uniqueOptions } from "./model";
import { control } from "./ui";

export function ExercisePicker({
  value,
  onChange,
  options,
  disabled,
  student,
  ...aria
}: AriaAttributes & {
  value: string;
  onChange: (value: string) => void;
  options: string[];
  disabled?: boolean;
  student?: boolean;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const query = normalize(value);
  const matches = uniqueOptions(options).filter((name) =>
    normalize(name).includes(query),
  );
  const expanded = open && !disabled && matches.length > 0;
  const activeId = expanded && matches[active] ? `${id}-${active}` : undefined;

  useEffect(() => {
    if (activeId)
      document.getElementById(activeId)?.scrollIntoView({ block: "nearest" });
  }, [activeId]);

  const close = () => {
    setOpen(false);
    setActive(-1);
  };
  const choose = (name: string) => {
    onChange(name);
    close();
  };

  return (
    <Popover.Root open={expanded} onOpenChange={(next) => !next && close()}>
      <Popover.Anchor asChild>
        <div className="relative">
          <input
            {...aria}
            role="combobox"
            aria-autocomplete="list"
            aria-expanded={expanded}
            aria-controls={expanded ? id : undefined}
            aria-activedescendant={activeId}
            autoComplete="off"
            required
            maxLength={100}
            disabled={disabled}
            className={cn(control, "h-11 pr-10 text-base sm:text-sm")}
            placeholder="Es. Squat"
            value={value}
            onFocus={() => setOpen(true)}
            onClick={() => setOpen(true)}
            onChange={(event) => {
              onChange(event.target.value);
              setActive(-1);
              setOpen(true);
            }}
            onKeyDown={(event) => {
              if (event.nativeEvent.isComposing) return;
              if (event.key === "Tab") close();
              if (event.key === "Escape" && expanded) {
                event.preventDefault();
                close();
              }
              if (event.key === "Enter" && expanded && matches[active]) {
                event.preventDefault();
                choose(matches[active]);
              }
              if (
                matches.length &&
                ["ArrowDown", "ArrowUp"].includes(event.key)
              ) {
                event.preventDefault();
                setOpen(true);
                const last = matches.length - 1;
                setActive((index) =>
                  event.key === "ArrowDown"
                    ? Math.min(index + 1, last)
                    : index < 0
                      ? last
                      : Math.max(index - 1, 0),
                );
              }
            }}
          />
          <ChevronDown
            className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden
          />
        </div>
      </Popover.Anchor>
      <Popover.Portal>
        <Popover.Content
          role="presentation"
          align="start"
          sideOffset={6}
          collisionPadding={12}
          onOpenAutoFocus={(event) => event.preventDefault()}
          onCloseAutoFocus={(event) => event.preventDefault()}
          onInteractOutside={(event) => {
            if (
              event.target instanceof HTMLInputElement &&
              event.target.getAttribute("aria-controls") === id
            )
              event.preventDefault();
          }}
          className={cn(
            "z-[65] w-[var(--radix-popover-trigger-width)] max-w-[calc(100vw-24px)] rounded-xl border bg-card text-foreground shadow-[0_8px_30px_#00000014]",
            student && "student-area",
          )}
        >
          <ul
            id={id}
            role="listbox"
            aria-labelledby={aria["aria-labelledby"]}
            className="max-h-[min(15rem,var(--radix-popover-content-available-height))] overflow-y-auto overscroll-contain p-1.5"
          >
            {matches.map((name, index) => (
              <li
                id={`${id}-${index}`}
                key={name}
                role="option"
                aria-selected={active === index}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => choose(name)}
                className={cn(
                  "flex min-h-11 cursor-pointer items-center justify-between gap-2 rounded-lg px-3 py-2 text-sm leading-snug hover:bg-muted",
                  active === index && "bg-muted",
                )}
              >
                {name}
                {normalize(name) === query && (
                  <Check className="size-4 shrink-0" aria-hidden />
                )}
              </li>
            ))}
          </ul>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
