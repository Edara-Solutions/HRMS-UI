import { type RefObject, useLayoutEffect, useRef } from "react";

import { useShiftWords } from "@/features/company-shifts";
import { cn } from "@/shared/lib/cn";
import { blockMinutes, minuteNow, scaleOf, type ScheduleDay } from "@/widgets/schedule-day";

const two = (value: number) => String(value).padStart(2, "0");
const clockOf = (minute: number) => `${two(Math.floor(minute / 60) % 24)}:${two(minute % 60)}`;

/** The height of one line of times, in pixels. */
const LINE = 18;

/**
 * How wide a time is drawn depends on the font, so each one is looked at and put on the first line
 * where it touches no other.
 */
function useClearTimes(times: RefObject<HTMLDivElement | null>) {
  useLayoutEffect(() => {
    const box = times.current;
    if (!box) return;
    function place() {
      const labels = [...(box?.querySelectorAll<HTMLElement>("[data-row]") ?? [])];
      // Nothing is measured where nothing is laid out.
      if (!box || !labels[0]?.offsetHeight) return;
      const lines: DOMRect[][] = [];
      for (const label of labels) {
        const at = label.getBoundingClientRect();
        const clear = lines.findIndex((line) =>
          line.every((other) => at.right + 4 <= other.left || at.left >= other.right + 4),
        );
        const row = clear < 0 ? lines.push([]) - 1 : clear;
        lines[row]?.push(at);
        label.dataset.row = `${row}`;
        label.style.top = `${4 + row * LINE}px`;
      }
      box.style.height = `${4 + lines.length * LINE}px`;
    }
    place();
    const resized = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(place);
    resized?.observe(box);
    document.fonts?.addEventListener("loadingdone", place);
    return () => {
      resized?.disconnect();
      document.fonts?.removeEventListener("loadingdone", place);
    };
  });
}

/** The chosen day's hours along a line, with the present on it when the day is today. */
export function LineOfHours({ day, now }: { day: ScheduleDay; now: number | null }) {
  const { time } = useShiftWords();
  const times = useRef<HTMLDivElement>(null);
  useClearTimes(times);
  if (!day.periods.length) return null;
  const [lo, hi] = scaleOf([day], { from: 6, to: 22 });
  const share = (minute: number) =>
    Math.min(100, Math.max(0, ((minute - lo * 60) / ((hi - lo) * 60)) * 100));
  const present = now === null ? null : minuteNow(day, now);
  // A time too near the one before it drops to a second line.
  const labels = day.periods
    .flatMap((period) => {
      const { start, end } = blockMinutes(period);
      return [
        { minute: start, value: period.start },
        { minute: end, value: period.end },
      ];
    })
    .reduce<{ minute: number; value: string; row: 0 | 1 }[]>((placed, label) => {
      const last = placed.at(-1);
      const near = last?.row === 0 && share(label.minute) - share(last.minute) < 14;
      return [...placed, { ...label, row: near ? 1 : 0 }];
    }, []);
  return (
    <div className="pt-7" aria-hidden="true">
      <div className="relative h-3 rounded-full bg-[var(--color-surface-2)]">
        {day.periods.map((period) => {
          const { start, end } = blockMinutes(period);
          const done = present === null ? 0 : Math.min(end, Math.max(start, present)) - start;
          return (
            <span
              key={period.startsAt}
              className="absolute inset-y-0 overflow-hidden rounded-full bg-[color-mix(in_srgb,var(--color-primary)_24%,transparent)]"
              style={{
                insetInlineStart: `${share(start)}%`,
                width: `${share(end) - share(start)}%`,
              }}
            >
              <span
                className="absolute inset-y-0 start-0 bg-[var(--color-primary)]"
                style={{ width: `${end > start ? (done / (end - start)) * 100 : 0}%` }}
              />
            </span>
          );
        })}
        {present !== null && present > lo * 60 && present < hi * 60 && (
          <span
            className="absolute -inset-y-1.5 w-0.5 bg-[var(--color-text)]"
            style={{ insetInlineStart: `${share(present)}%` }}
          >
            <span className="absolute -top-5 start-0 -translate-x-1/2 whitespace-nowrap text-[11px] font-semibold tabular-nums rtl:translate-x-1/2">
              {time(clockOf(present))}
            </span>
          </span>
        )}
      </div>
      <div
        ref={times}
        className={cn(
          "relative text-[11px] tabular-nums",
          labels.some(({ row }) => row) ? "h-9" : "h-5",
        )}
      >
        {labels.map(({ minute, value, row }) => (
          <span
            key={minute}
            data-row={row}
            className={cn(
              "absolute -translate-x-1/2 whitespace-nowrap text-[var(--color-text-muted)] rtl:translate-x-1/2",
              row ? "top-5" : "top-1",
            )}
            style={{ insetInlineStart: `${share(minute)}%` }}
          >
            {time(value)}
          </span>
        ))}
      </div>
    </div>
  );
}
