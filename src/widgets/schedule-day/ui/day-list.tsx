import { useTranslation } from "react-i18next";

import { cn } from "@/shared/lib/cn";

import type { SchedulePerson } from "../model/day";
import { DayBlock } from "./day-block";
import { DayButton } from "./day-button";
import { PersonName } from "./person-name";
import { useDayWords } from "./use-day-words";
import type { DayChoice } from "./week-table";

interface DayListProps extends DayChoice {
  /** Names the list. */
  title: string;
  people: readonly SchedulePerson[];
  dates: readonly string[];
  today: string;
  picked: string;
  onPick: (date: string) => void;
}

/** The narrow screen's view: a strip of seven days, and everyone's day for the one picked. */
export function DayList(props: DayListProps) {
  const { title, people, dates, today, picked, onPick, onDay, open, branches } = props;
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
              {date === today ? (
                <>
                  {/* Where "Today" has no room in any font, the weekday stands in for it. */}
                  <span className="@max-[2.25rem]:hidden">{words.nearDate(date, today)}</span>
                  <span className="hidden @max-[2.25rem]:inline">{words.columnWeekday(date)}</span>
                </>
              ) : (
                words.columnWeekday(date)
              )}
            </span>
            <span className="text-lg tabular-nums">{words.dayNumber(date)}</span>
          </button>
        ))}
      </div>
      <ul aria-label={title}>
        {people.map((person) => {
          const day = person.days.find((candidate) => candidate.date === picked);
          const block = day && (
            <DayBlock
              description={words.describe(day, person.branch?.publicId)}
              variant="band"
              strong={day.changed}
            />
          );
          return (
            <li
              key={person.publicId}
              className="grid min-h-[4.5rem] grid-cols-1 items-center gap-2 border-t border-[var(--color-border)] py-2 min-[22.5rem]:grid-cols-2"
            >
              <PersonName person={person} branch={branches} wrap />
              {day && onDay ? (
                <DayButton
                  person={person}
                  day={day}
                  open={open?.publicId === person.publicId && open.date === day.date}
                  onClick={() => onDay(person, day)}
                  className="grid text-start"
                >
                  {block}
                </DayButton>
              ) : (
                block
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
