import type { ReactNode } from "react";

import { cn } from "@/shared/lib/cn";

import { dayMinutes, type Repeats, type ShiftDay } from "../model/shift-week";
import { DayBar } from "./day-bar";
import { useShiftWords } from "./use-shift-words";

interface ShiftWeekProps {
  days: ShiftDay[];
  repeats: Repeats;
  label: string;
  /** What is wrong with a day, already translated. */
  problems?: Partial<Record<number, string>>;
  action?: (day: number) => ReactNode;
  /** A day whose hours cannot be counted yet, without a problem of its own. */
  lengthUnknown?: (day: number) => boolean;
  /** Shown under a day's row while it is being changed. */
  editor?: (day: number) => ReactNode;
}

export const dayProblemId = (day: number) => `shift-day-problem-${day}`;

/** A week or a cycle, one row per day, under one scale of hours. */
export function ShiftWeek(props: ShiftWeekProps) {
  const { days, repeats, label, problems, lengthUnknown, action, editor } = props;
  const words = useShiftWords();
  const muted = "text-[var(--color-text-muted)]";
  const columns = cn(
    "grid items-center gap-x-3 gap-y-1.5 px-4",
    action
      ? "grid-cols-[minmax(0,1fr)_auto_auto_auto] @3xl:grid-cols-[6rem_4.5rem_minmax(8rem,1fr)_13rem_4.5rem_4.5rem]"
      : "grid-cols-[minmax(0,1fr)_auto_auto] @3xl:grid-cols-[6rem_4.5rem_minmax(8rem,1fr)_13rem_4.5rem]",
  );
  // A long cycle scrolls in its own area, under the scale.
  const long = days.length > 14;
  if (days.length === 0) return null;
  return (
    <div
      // Where nothing inside takes focus, the area itself does, so that keys can scroll it.
      tabIndex={long && !action ? 0 : undefined}
      className={cn(
        "@container rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)]",
        long && "max-h-[36rem] overflow-y-auto",
      )}
    >
      <div
        aria-hidden="true"
        className={cn(
          columns,
          "border-b border-[var(--color-border)] py-1.5",
          long && "sticky top-0 z-10 bg-[var(--color-surface)]",
        )}
      >
        <span
          className={cn(
            "col-span-full flex justify-between whitespace-nowrap text-[10px] tabular-nums @3xl:col-span-1 @3xl:col-start-3",
            muted,
          )}
        >
          {[0, 6, 12, 18, 24].map((hour) => (
            // No width of its own, so that each label is centred on its line.
            <span key={hour} className="flex w-0 justify-center">
              {words.hourMark(hour)}
            </span>
          ))}
        </span>
      </div>
      <ul aria-label={label} className="divide-y divide-[var(--color-border)]">
        {days.map((day, index) => {
          const off = day.kind === "off";
          const name = words.dayName(index, repeats);
          return (
            // A day is told apart only by its place in the cycle.
            <li key={name} aria-label={name} className="py-2.5">
              <div className={cn(columns, "text-[13px]")}>
                <span className="order-1 font-semibold @3xl:order-none">{name}</span>
                <span className="order-2 @3xl:order-none">{!off && words.kind(day.kind)}</span>
                <span className="order-6 col-span-full @3xl:order-none @3xl:col-span-1">
                  <DayBar days={days} day={index} />
                </span>
                <span
                  className={cn(
                    "order-5 col-span-full tabular-nums @3xl:order-none @3xl:col-span-1",
                    off && muted,
                  )}
                >
                  {words.hours(day)}
                </span>
                <span
                  className={cn("order-3 text-end text-xs tabular-nums @3xl:order-none", muted)}
                >
                  {!off &&
                    !problems?.[index] &&
                    !lengthUnknown?.(index) &&
                    words.length(dayMinutes(day))}
                </span>
                {action && (
                  <span className="order-4 justify-self-end @3xl:order-none">{action(index)}</span>
                )}
              </div>
              {problems?.[index] && (
                <p
                  id={dayProblemId(index)}
                  role="alert"
                  data-problem
                  tabIndex={-1}
                  className="mt-1 px-4 text-xs text-[var(--color-danger)]"
                >
                  {problems[index]}
                </p>
              )}
              <div className="px-4">{editor?.(index)}</div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
