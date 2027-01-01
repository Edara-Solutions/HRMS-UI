import { useShiftWords } from "@/features/company-shifts";
import { blockMinutes, minuteNow, scaleOf, type ScheduleDay } from "@/widgets/schedule-day";

/** The chosen day's hours along a line, with the present on it when the day is today. */
export function LineOfHours({ day, now }: { day: ScheduleDay; now: number | null }) {
  const { time, hourMark } = useShiftWords();
  if (!day.periods.length) return null;
  const [lo, hi] = scaleOf([day], { from: 6, to: 22 });
  const share = (minute: number) =>
    Math.min(100, Math.max(0, ((minute - lo * 60) / ((hi - lo) * 60)) * 100));
  const present = now === null ? null : minuteNow(day, now);
  return (
    <div className="pt-6" aria-hidden="true">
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
            className="absolute -inset-y-1 w-0.5 bg-[var(--color-text)]"
            style={{ insetInlineStart: `${share(present)}%` }}
          />
        )}
      </div>
      <div className="relative h-5 text-[11px] tabular-nums text-[var(--color-text-faint)]">
        <span className="absolute start-0 top-1">{hourMark(lo)}</span>
        <span className="absolute end-0 top-1">{hourMark(hi)}</span>
        {day.periods.map((period) => {
          const { start, end } = blockMinutes(period);
          return [
            { minute: start, value: period.start },
            { minute: end, value: period.end },
          ].map(({ minute, value }) => (
            <span
              key={`${period.startsAt}-${minute}`}
              className="absolute top-1 -translate-x-1/2 text-[var(--color-text-muted)] rtl:translate-x-1/2"
              style={{ insetInlineStart: `${share(minute)}%` }}
            >
              {time(value)}
            </span>
          ));
        })}
      </div>
    </div>
  );
}
