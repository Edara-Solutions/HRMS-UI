import { dayBars, type ShiftDay } from "@/features/company-shifts";
import { cn } from "@/shared/lib/cn";

interface DayBarProps {
  days: ShiftDay[];
  day: number;
  /** The hours being replaced, drawn faintly behind. */
  before?: ShiftDay[];
}

/** One day's 24 hours as a track; the words beside it say the same. */
export function DayBar({ days, day, before }: DayBarProps) {
  return (
    <span aria-hidden="true" className="relative block h-4 min-w-0">
      {[0, 25, 50, 75, 100].map((line) => (
        <span
          key={line}
          className="absolute inset-y-0 border-s border-[var(--color-border)]"
          style={{ insetInlineStart: `${line}%` }}
        />
      ))}
      {before &&
        dayBars(before, day).map((bar) => (
          <span
            key={`before-${bar.carried}-${bar.start}-${bar.width}`}
            data-before
            className="absolute inset-y-0 rounded-[var(--radius-sm)] bg-[var(--color-text-faint)] opacity-25"
            style={{ insetInlineStart: `${bar.start}%`, width: `${bar.width}%` }}
          />
        ))}
      {dayBars(days, day).map((bar) => (
        <span
          key={`${bar.carried}-${bar.start}-${bar.width}`}
          className={cn(
            "absolute inset-y-[3px] rounded-[var(--radius-sm)]",
            bar.kind === "remote"
              ? "border border-[var(--color-primary)] bg-[var(--color-primary-soft)]"
              : "bg-[var(--color-primary)]",
            bar.carried && "opacity-45",
          )}
          style={{ insetInlineStart: `${bar.start}%`, width: `${bar.width}%` }}
        />
      ))}
    </span>
  );
}
