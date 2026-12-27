import { cn } from "@/shared/lib/cn";

import { dayBars, type ShiftDay } from "../model/shift-week";

/** One day's 24 hours as a track; the words beside it say the same. */
export function DayBar({ days, day }: { days: ShiftDay[]; day: number }) {
  return (
    <span aria-hidden="true" className="relative block h-4 min-w-0">
      {[0, 25, 50, 75, 100].map((line) => (
        <span
          key={line}
          className="absolute inset-y-0 border-s border-[var(--color-border)]"
          style={{ insetInlineStart: `${line}%` }}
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
