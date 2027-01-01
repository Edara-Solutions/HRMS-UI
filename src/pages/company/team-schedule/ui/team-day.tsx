import { useTranslation } from "react-i18next";

import { cn } from "@/shared/lib/cn";
import { DayBlock, type SchedulePerson, useDayWords } from "@/widgets/schedule-day";

import { PersonName } from "./team-table";

interface TeamDayProps {
  people: readonly SchedulePerson[];
  dates: readonly string[];
  today: string;
  picked: string;
  onPick: (date: string) => void;
}

/** The narrow screen's view: a strip of seven days, and everyone's day for the one picked. */
export function TeamDay({ people, dates, today, picked, onPick }: TeamDayProps) {
  const { t } = useTranslation("schedule");
  const words = useDayWords();
  return (
    <div className="space-y-3 lg:hidden">
      <div role="group" aria-label={t("team.days")} className="grid grid-cols-7 gap-1">
        {dates.map((date) => (
          <button
            key={date}
            type="button"
            aria-pressed={date === picked}
            aria-label={words.fullDate(date)}
            onClick={() => onPick(date)}
            className={cn(
              "flex min-h-14 min-w-0 cursor-pointer flex-col items-center justify-center rounded-[var(--radius-md)] [container-type:inline-size] border border-transparent focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--color-primary)]",
              date === picked &&
                "border-[var(--color-border)] bg-[var(--color-surface)] font-bold text-[var(--color-primary)]",
            )}
          >
            <span className="max-w-full truncate text-[length:clamp(0.5625rem,28cqw,0.6875rem)] text-[var(--color-text-muted)]">
              {date === today ? words.nearDate(date, today) : words.columnWeekday(date)}
            </span>
            <span className="text-lg tabular-nums">{words.dayNumber(date)}</span>
          </button>
        ))}
      </div>
      <ul aria-label={t("team.title")}>
        {people.map((person) => {
          const day = person.days.find((candidate) => candidate.date === picked);
          return (
            <li
              key={person.publicId}
              className="grid min-h-[4.5rem] grid-cols-1 items-center gap-2 min-[22.5rem]:grid-cols-2 border-t border-[var(--color-border)] py-2"
            >
              <PersonName person={person} wrap />
              {day && (
                <DayBlock
                  description={words.describe(day, person.branch?.publicId)}
                  variant="band"
                  strong={day.changed}
                />
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
