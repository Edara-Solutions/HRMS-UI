import { type ComponentProps, type KeyboardEvent, useState, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";

import { usePreferencesStore } from "@/shared/config";
import { cn } from "@/shared/lib/cn";

import { bands, dayKey, type ScheduleDay, type SchedulePerson } from "../model/day";
import { DayBlock } from "./day-block";
import { DayButton } from "./day-button";
import { PersonName } from "./person-name";
import { useDayWords } from "./use-day-words";

export interface DayChoice {
  /** Each day becomes a button; without this the schedule is read-only. */
  onDay?: (person: SchedulePerson, day: ScheduleDay) => void;
  /** The day a form is open for. */
  open?: { publicId: string; date: string } | null;
  /** Name each person's Branch beside their Department. */
  branches?: boolean;
}

interface WeekTableProps extends DayChoice {
  /** The day a link names. */
  marked?: string;
  people: readonly SchedulePerson[];
  dates: readonly string[];
  today: string;
}

/** The one day of a table in the tab order. Only the days it leaves and reaches draw again. */
function createTabStop() {
  let at: string | undefined;
  const listeners = new Set<() => void>();
  return {
    read: () => at,
    move(key: string) {
      at = key;
      for (const listener of listeners) listener();
    },
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
}

type TabStopButtonProps = ComponentProps<typeof DayButton> & {
  stop: ReturnType<typeof createTabStop>;
  /** Every day of the table, the first first. */
  keys: ReadonlySet<string>;
};

function TabStopButton({ stop, keys, ...props }: TabStopButtonProps) {
  const key = dayKey(props.person.publicId, props.day.date);
  const tabbed = useSyncExternalStore(stop.subscribe, () => {
    const at = stop.read();
    return at && keys.has(at) ? at === key : keys.values().next().value === key;
  });
  return <DayButton {...props} tabIndex={tabbed ? 0 : -1} onFocus={() => stop.move(key)} />;
}

const steps: Record<string, readonly [number, number]> = {
  ArrowUp: [-1, 0],
  ArrowDown: [1, 0],
  ArrowLeft: [0, -1],
  ArrowRight: [0, 1],
};

/** Today's colour, down its own column and no further. */
const TINT = "color-mix(in srgb, var(--color-primary) 5%, transparent)";

/** Tints one day of a cell that is `span` days wide, under whatever the cell holds. */
function tintOf(day: number, span: number, rtl: boolean) {
  if (day < 0 || day >= span) return undefined;
  const [from, to] = [(day / span) * 100, ((day + 1) / span) * 100];
  return `linear-gradient(to ${rtl ? "left" : "right"}, transparent ${from}%, ${TINT} 0 ${to}%, transparent 0)`;
}

/** People down, seven days across, equal neighbouring days joined into one band. */
export function WeekTable(props: WeekTableProps) {
  const { people, dates, today, marked, onDay, open, branches } = props;
  const { t } = useTranslation("schedule");
  const words = useDayWords();
  const rtl = usePreferencesStore((state) => state.locale === "ar");
  const [stop] = useState(createTabStop);
  const keys = new Set(
    people.flatMap((person) => dates.map((date) => dayKey(person.publicId, date))),
  );

  function arrows(event: KeyboardEvent<HTMLButtonElement>) {
    const step = steps[event.key];
    if (!step) return;
    event.preventDefault();
    const [down, across] = step;
    const row = event.currentTarget.closest("tr");
    const inRow = [...(row?.querySelectorAll<HTMLElement>("[data-day]") ?? [])];
    const index = inRow.indexOf(event.currentTarget) + (rtl ? -across : across);
    const beside = down < 0 ? row?.previousElementSibling : row?.nextElementSibling;
    const next = down ? beside?.querySelectorAll<HTMLElement>("[data-day]")[index] : inRow[index];
    next?.focus();
  }

  return (
    <table className="w-full table-fixed border-separate border-spacing-0 max-lg:hidden">
      <colgroup>
        <col className="w-44" />
      </colgroup>
      <thead>
        <tr>
          <th scope="col" className="pb-2 text-start align-bottom">
            <span className="sr-only">{t("team.person")}</span>
          </th>
          {dates.map((date) => (
            <th
              key={date}
              scope="col"
              // A cell of several days cannot take a column's colour, so each cell paints its own.
              style={{ backgroundImage: tintOf(date === today ? 0 : -1, 1, rtl) }}
              className={cn(
                "pb-2 pt-1 font-normal",
                date === marked &&
                  "rounded-[var(--radius-md)] ring-1 ring-inset ring-[var(--color-primary)]",
              )}
            >
              {date === marked && <span className="sr-only">{t("team.chosen")}</span>}
              <span
                className={cn(
                  "block truncate text-xs text-[var(--color-text-muted)]",
                  date === today && "font-bold text-[var(--color-primary)]",
                )}
              >
                {date === today ? words.nearDate(date, today) : words.shortWeekday(date)}
              </span>
              <span
                className={cn(
                  "block text-xl font-light tabular-nums",
                  date === today && "font-semibold text-[var(--color-primary)]",
                )}
              >
                {words.dayNumber(date)}
              </span>
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {people.map((person) => (
          <tr key={person.publicId}>
            <th scope="row" className="border-t border-[var(--color-border)] pe-2 text-start">
              <PersonName person={person} branch={branches} />
            </th>
            {bands(person.days).map(({ day, span }) => {
              const start = person.days.indexOf(day);
              const last = person.days[start + span - 1] ?? day;
              const block = (
                <DayBlock
                  description={words.describe(day, person.branch?.publicId)}
                  variant="band"
                  strong={day.changed}
                  className="h-full"
                />
              );
              return (
                <td
                  key={day.date}
                  colSpan={span}
                  className="h-[62px] border-t border-[var(--color-border)] px-0.5 py-2"
                  style={{ backgroundImage: tintOf(dates.indexOf(today) - start, span, rtl) }}
                >
                  {onDay ? (
                    // The band keeps its look; a button lies over each of its days.
                    <div className="relative h-full">
                      <div aria-hidden="true" className="h-full">
                        {block}
                      </div>
                      <div
                        className="absolute inset-0 grid"
                        style={{ gridTemplateColumns: `repeat(${span}, minmax(0, 1fr))` }}
                      >
                        {person.days.slice(start, start + span).map((each) => (
                          <TabStopButton
                            stop={stop}
                            keys={keys}
                            key={each.date}
                            person={person}
                            day={each}
                            open={open?.publicId === person.publicId && open.date === each.date}
                            onKeyDown={arrows}
                            onClick={() => onDay(person, each)}
                          />
                        ))}
                      </div>
                    </div>
                  ) : (
                    <>
                      <span className="sr-only">
                        {span > 1
                          ? t("team.span", {
                              from: words.fullDate(day.date),
                              to: words.fullDate(last.date),
                            })
                          : words.fullDate(day.date)}
                      </span>
                      {block}
                    </>
                  )}
                </td>
              );
            })}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
