import { cn } from "@/shared/lib/cn";

import { LONG_CYCLE_DAYS, type Repeats, type ShiftDay } from "../model/shift-week";
import { useShiftWords } from "./use-shift-words";

const styles = {
  onsite: "border-[var(--color-primary)] bg-[var(--color-primary)] text-[var(--color-on-primary)]",
  remote:
    "border-[var(--color-primary)] bg-[var(--color-primary-soft)] text-[var(--color-primary)]",
  off: "border-[var(--color-border)] text-[var(--color-text-muted)]",
};

/** The days at a glance, seven to a line; the hours in words beside it say the same. */
export function WeekStrip({ days, repeats }: { days: ShiftDay[]; repeats: Repeats }) {
  const words = useShiftWords();
  // Past two weeks the squares say less than their number does.
  if (days.length > LONG_CYCLE_DAYS) return <span>{words.dayCount(days.length)}</span>;
  return (
    <span aria-hidden="true" className="flex w-39 flex-wrap gap-0.5">
      {days.map((day, index) => {
        const mark = repeats === "week" ? words.initialDayName(index) : index + 1;
        return (
          // A day is told apart only by its place in the cycle.
          <span
            key={words.dayName(index, repeats)}
            className={cn(
              "grid size-5 place-items-center rounded-[var(--radius-sm)] border text-[10px] font-semibold",
              styles[day.kind],
            )}
          >
            {mark}
          </span>
        );
      })}
    </span>
  );
}
