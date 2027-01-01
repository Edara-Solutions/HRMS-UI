import { MapPin, Timer } from "lucide-react";
import { useTranslation } from "react-i18next";

import { usePreferencesStore } from "@/shared/config";
import { cn } from "@/shared/lib/cn";
import {
  daysBetween,
  isRunning,
  minutesLeft,
  ReasonMarks,
  type ScheduleDay,
  useDayWords,
} from "@/widgets/schedule-day";

import { LineOfHours } from "./line-of-hours";

interface DayHeroProps {
  day: ScheduleDay;
  today: string;
  now: number;
}

/** The chosen day, large. */
export function DayHero({ day, today, now }: DayHeroProps) {
  const { t } = useTranslation("schedule");
  const words = useDayWords();
  // The 12-hour clock writes more, so it takes smaller type until the screen is wide.
  const twelve = usePreferencesStore((state) => state.clock === "12h");
  const { tone, working, label, place, periods, reasons } = words.describe(day);
  const isToday = day.date === today;
  const away = daysBetween(today, day.date);
  // Only a night still running is shown from the day before.
  const began = away === -1 && isRunning(day, now);
  const date = words.fullDate(day.date);
  const nearWords = [
    { is: isToday, word: "day.today", line: "day.dateToday" },
    { is: away === 1, word: "day.tomorrow", line: "day.dateTomorrow" },
    { is: began, word: "day.began", line: "day.dateBegan" },
  ].find(({ is }) => is);
  const line = nearWords ? t(nearWords.line, { date }) : date;
  const near = nearWords ? t(nearWords.word) : null;
  const current = isToday || began;
  const left = current ? minutesLeft(day, now) : null;
  return (
    <section aria-label={t("chosen")} className="min-w-0">
      {/* Announced when the day changes; the time left would be read every minute. */}
      <p aria-live="polite" className="text-sm text-[var(--color-text-muted)]">
        {near ? (
          <>
            <strong className="font-semibold text-[var(--color-primary)]">{near}</strong>
            {line.slice(near.length)}
          </>
        ) : (
          line
        )}
      </p>
      {periods.length ? (
        <div
          className={cn(
            "mt-2 font-extralight leading-tight tracking-tight tabular-nums",
            periods.length > 1
              ? "text-[clamp(1.5rem,8.5vw,2.25rem)] sm:text-5xl"
              : twelve
                ? "text-[clamp(1.75rem,9vw,3rem)] sm:text-5xl xl:text-[4.25rem]"
                : "text-[clamp(1.5rem,9vw,3rem)] sm:text-[4.25rem]",
          )}
        >
          {periods.map((period) => (
            <p key={period.text}>
              {/* A line may break between the two times, never inside one. */}
              <span data-time className="inline-block whitespace-nowrap">
                {period.text.slice(0, period.text.lastIndexOf(period.end)).trim()}
              </span>{" "}
              <span data-time className="inline-block whitespace-nowrap">
                {period.end}
              </span>
              {period.note && <span className="ms-2 text-sm font-normal">{period.note}</span>}
            </p>
          ))}
        </div>
      ) : (
        <p className="mt-2 text-4xl font-extralight tracking-tight sm:text-5xl">
          {tone === "none" ? t("day.noneShort") : label}
        </p>
      )}
      <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-[var(--color-text-muted)]">
        {working && (
          <p className="flex items-center gap-1.5 text-[var(--color-text)]">
            <MapPin size={14} aria-hidden="true" />
            {place}
          </p>
        )}
        {tone === "none" && <p className="text-[var(--color-text)]">{t("day.contact")}</p>}
        {left !== null && (
          <p className="flex items-center gap-1.5">
            <Timer size={14} aria-hidden="true" />
            {words.left(left)}
          </p>
        )}
        <ReasonMarks reasons={reasons} />
      </div>
      <LineOfHours key={day.date} day={day} now={current ? now : null} />
    </section>
  );
}
