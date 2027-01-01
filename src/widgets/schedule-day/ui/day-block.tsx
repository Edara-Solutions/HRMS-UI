import { cn } from "@/shared/lib/cn";

import type { DayTone } from "../model/day";
import { ReasonMarks } from "./reason-marks";
import type { DayDescription } from "./use-day-words";

/** On site is filled, remote outlined, no schedule dashed and a day off plain. */
const toneClassName: Record<DayTone, string> = {
  onsite: "bg-[color-mix(in_srgb,var(--color-primary)_12%,var(--color-surface))]",
  remote:
    "bg-[var(--color-surface)] ring-[1.5px] ring-inset ring-[color-mix(in_srgb,var(--color-primary)_45%,transparent)]",
  off: "text-[var(--color-text-muted)]",
  none: "border border-dashed border-[var(--color-text-faint)] text-[var(--color-text-muted)]",
  outside: "text-[var(--color-text-muted)]",
};
const solid =
  "bg-[var(--color-primary-fill)] text-[var(--color-on-primary)] ring-0 [&_*]:text-[var(--color-on-primary)]";

interface DayBlockProps {
  description: DayDescription;
  /** A `column` stacks the hours in a calendar; a `band` runs along a row of days. */
  variant: "column" | "band";
  /** Filled solid: the day to look at first. */
  strong?: boolean;
  className?: string;
}

/** One day's hours, place and reasons, as every calendar and table shows it. */
export function DayBlock({ description, variant, strong, className }: DayBlockProps) {
  const { tone, working, place, label, periods, reasons } = description;
  const column = variant === "column";
  // Spans throughout, so that a screen may make the whole day a button.
  return (
    <span
      className={cn(
        "flex min-w-0 flex-col justify-center gap-0.5 overflow-hidden rounded-[var(--radius-md)] px-2 py-1 text-xs",
        column && "items-center text-center max-sm:px-0.5",
        toneClassName[tone],
        strong && working && solid,
        className,
      )}
    >
      {periods.map((period) => (
        <span
          key={period.text}
          className={cn(
            "font-semibold tabular-nums",
            column ? "flex flex-col text-sm leading-tight max-sm:text-[11px]" : "text-[13px]",
          )}
        >
          {column ? (
            <>
              <span>{period.start}</span>
              <span className="sr-only">–</span>
              <span>{period.end}</span>
            </>
          ) : (
            period.text
          )}
          {period.note && <span className="text-[11px] font-normal">{period.note}</span>}
        </span>
      ))}
      <span
        className={cn(
          "min-w-0 break-words",
          column && "max-sm:text-[11px]",
          working && "text-[var(--color-text-muted)]",
        )}
      >
        {working ? place : label}
      </span>
      <ReasonMarks
        reasons={reasons}
        variant={column ? "fit" : "words"}
        className={cn(column && "justify-center max-sm:gap-x-1")}
      />
    </span>
  );
}
