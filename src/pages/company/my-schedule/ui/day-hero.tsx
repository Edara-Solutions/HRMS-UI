import { MapPin, Timer } from "lucide-react";
import { useTranslation } from "react-i18next";

import { cn } from "@/shared/lib/cn";
import {
  daysBetween,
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
  const { tone, working, label, place, periods, reasons } = words.describe(day);
  const isToday = day.date === today;
  const away = daysBetween(today, day.date);
  const date = words.fullDate(day.date);
  const line =
    away === 0 ? t("day.dateToday", { date }) : away === 1 ? t("day.dateTomorrow", { date }) : date;
  const left = isToday ? minutesLeft(day, now) : null;
  return (
    <section aria-label={t("chosen")} aria-live="polite" className="min-w-0">
      <p
        className={cn(
          "text-sm text-[var(--color-text-muted)]",
          (away === 0 || away === 1) && "font-semibold text-[var(--color-primary)]",
        )}
      >
        {line}
      </p>
      {periods.length ? (
        <div
          className={cn(
            "mt-2 font-extralight leading-tight tracking-tight tabular-nums",
            periods.length > 1
              ? "text-4xl sm:text-5xl"
              : "text-4xl min-[22rem]:text-5xl sm:text-6xl",
          )}
        >
          {periods.map((period) => (
            <p key={period.text}>
              {period.text}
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
      <LineOfHours day={day} now={isToday ? now : null} />
    </section>
  );
}
