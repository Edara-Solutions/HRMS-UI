import { type KeyboardEvent, type ReactNode, type TouchEvent, useRef } from "react";
import { useTranslation } from "react-i18next";

import { useShiftWords } from "@/features/company-shifts";
import { usePreferencesStore } from "@/shared/config";
import { cn } from "@/shared/lib/cn";
import {
  blockFits,
  blockMinutes,
  CALENDAR_HOURS,
  DayBlock,
  type DayDescription,
  minuteNow,
  scaleOf,
  type ScheduleDay,
  splitFits,
  useDayWords,
} from "@/widgets/schedule-day";

import { useMeasuredRoom } from "./use-measured-room";
import { useDesk, useWide } from "./use-wide";

const SWIPE = 50;

interface WeekCalendarProps {
  days: readonly ScheduleDay[];
  /** The person's Branch now. */
  homeBranch: string | null;
  today: string;
  picked: string;
  now: number;
  onPick: (date: string) => void;
  /** 1 for the week after, -1 for the one before. */
  onWeek: (step: 1 | -1) => void;
  /** What follows the week, told whether a block had to leave its words out. */
  below: (crowded: boolean) => ReactNode;
}

/** Seven days side by side, their hours running down. */
export function WeekCalendar({
  days,
  homeBranch,
  today,
  picked,
  now,
  onPick,
  onWeek,
  below,
}: WeekCalendarProps) {
  const { t } = useTranslation("schedule");
  const words = useDayWords();
  const { hourMark } = useShiftWords();
  const rtl = usePreferencesStore((state) => state.locale === "ar");
  const twelve = usePreferencesStore((state) => state.clock === "12h");
  const desk = useDesk();
  const wide = useWide();
  const touched = useRef<number | null>(null);

  const calendar = useRef<HTMLDivElement>(null);
  const described = days.map((day) => words.describe(day, homeBranch));
  const levels = useMeasuredRoom(
    calendar,
    JSON.stringify([twelve, desk, wide, described.map(({ said }) => said)]),
  );

  const [lo, hi] = scaleOf(days, CALENDAR_HOURS);
  const down = (minute: number) => ((minute - lo * 60) / ((hi - lo) * 60)) * 100;
  // Lines and their labels every third hour, inside the scale.
  const first = Math.floor(lo / 3) * 3 + 3;
  const marks = Array.from({ length: Math.ceil((hi - first) / 3) }, (_, i) => first + i * 3);

  const swipeEnd = (event: TouchEvent) => {
    const end = event.changedTouches[0]?.clientX;
    if (touched.current === null || end === undefined) return;
    const moved = (end - touched.current) * (rtl ? -1 : 1);
    touched.current = null;
    if (Math.abs(moved) > SWIPE) onWeek(moved < 0 ? 1 : -1);
  };
  const arrows = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    const forward = (event.key === "ArrowRight") !== rtl;
    const button = event.currentTarget;
    const next = forward ? button.nextElementSibling : button.previousElementSibling;
    if (next instanceof HTMLButtonElement) {
      next.focus();
      next.click();
    }
  };

  const block = (day: ScheduleDay, description: DayDescription) => {
    const strong = day.date === today;
    const level = levels[day.date] ?? 0;
    if (!day.periods.length) {
      // Where its reasons do not fit, the list under the week says them.
      const shown = level ? { ...description, reasons: [] } : description;
      return <DayBlock description={shown} variant="column" className="absolute inset-0" />;
    }
    // The blocks of a split day too short to stand apart become one that lists both.
    const joined = level > 1 || !splitFits(day, [lo, hi], { desk, wide, twelve });
    const blocks = day.periods.map((period, index) => ({
      key: period.startsAt,
      ...blockMinutes(period),
      periods: description.periods.slice(index, index + 1),
      reasons: index === 0 ? description.reasons : [],
      bare: level > 0 || !blockFits(day, index, [lo, hi], { desk, wide, twelve }),
    }));
    const [first] = blocks;
    const shown =
      joined && first
        ? [
            {
              ...first,
              end: blocks.at(-1)?.end ?? first.end,
              periods: description.periods,
              bare: true,
            },
          ]
        : blocks;
    return shown.map(({ key, start, end, periods, reasons, bare }) => {
      return (
        // The space above gives way first, so a late block is held to the foot of the column.
        <div key={key} className="absolute inset-0 flex flex-col">
          <span className="min-h-0 shrink" style={{ height: `${down(start)}%` }} />
          {/* As tall as its time on the scale, and never shorter than its hours. */}
          <div className="flex shrink-0" style={{ minHeight: `${down(end) - down(start)}%` }}>
            <DayBlock
              description={{ ...description, periods, reasons }}
              variant="column"
              strong={strong}
              bare={bare}
              className="w-full"
            />
          </div>
        </div>
      );
    });
  };

  return (
    <>
      <div ref={calendar} className="flex min-w-0 gap-2 max-md:-mx-2.5 max-[22.5rem]:-mx-4">
        <div aria-hidden="true" className="w-11 shrink-0 pt-[61px] max-md:hidden">
          <div className="relative h-80">
            {marks.map((hour) => (
              <span
                key={hour}
                className="absolute end-1 -translate-y-1/2 text-[11px] tabular-nums text-[var(--color-text-faint)]"
                style={{ top: `${down(hour * 60)}%` }}
              >
                {hourMark(hour)}
              </span>
            ))}
          </div>
        </div>
        <div
          role="group"
          aria-label={t("week.label")}
          className="grid min-w-0 flex-1 touch-pan-y grid-cols-7 gap-1 max-md:gap-0.5"
          onTouchStart={(event) => {
            touched.current = event.touches[0]?.clientX ?? null;
          }}
          onTouchEnd={swipeEnd}
        >
          {days.map((day) => {
            const description = words.describe(day, homeBranch);
            const present = day.date === today ? minuteNow(day, now) : null;
            const pressed = day.date === picked;
            return (
              <button
                key={day.date}
                type="button"
                aria-pressed={pressed}
                aria-label={words.list([words.fullDate(day.date), description.said])}
                onClick={() => onPick(day.date)}
                onKeyDown={arrows}
                className={cn(
                  "flex min-w-0 cursor-pointer flex-col rounded-[var(--radius-lg)] border border-transparent p-1 transition-colors duration-[var(--motion-fast)] max-md:p-0",
                  "hover:bg-[var(--color-surface-2)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--color-primary)]",
                  pressed && "border-[var(--color-border)] bg-[var(--color-surface)]",
                )}
              >
                <span className="flex h-14 flex-col items-start justify-center ps-2 max-md:items-center max-md:ps-0">
                  <span
                    className={cn(
                      "max-w-full truncate text-xs text-[var(--color-text-muted)]",
                      day.date === today && "font-bold text-[var(--color-primary)]",
                    )}
                  >
                    <span className="max-lg:hidden">
                      {day.date === today
                        ? words.nearDate(day.date, today)
                        : words.longWeekday(day.date)}
                    </span>
                    <span className="lg:hidden">{words.columnWeekday(day.date)}</span>
                  </span>
                  <span
                    className={cn(
                      "text-2xl font-light tabular-nums max-md:text-xl",
                      day.date === today && "font-semibold text-[var(--color-primary)]",
                    )}
                  >
                    {words.dayNumber(day.date)}
                  </span>
                </span>
                <span
                  data-column={day.date}
                  className="relative block h-80 w-full [container-type:inline-size] rounded-[var(--radius-md)] max-md:h-72 max-md:bg-[color-mix(in_srgb,var(--color-surface-2)_55%,transparent)]"
                >
                  {marks.map((hour) => (
                    <span
                      key={hour}
                      className="absolute -inset-x-1.5 h-px bg-[var(--color-border)] opacity-70 max-md:hidden"
                      style={{ top: `${down(hour * 60)}%` }}
                    />
                  ))}
                  {hi > 24 && (
                    <span
                      className="absolute inset-x-0 border-t border-dashed border-[var(--color-text-faint)] max-md:hidden"
                      style={{ top: `${down(24 * 60)}%` }}
                    />
                  )}
                  {block(day, description)}
                  {present !== null && (
                    <span
                      className="absolute -start-1 size-2 -translate-y-1/2 rounded-full bg-[var(--color-danger)]"
                      style={{ top: `${Math.min(100, Math.max(0, down(present)))}%` }}
                    />
                  )}
                </span>
              </button>
            );
          })}
        </div>
      </div>
      {below(Object.keys(levels).length > 0)}
    </>
  );
}
