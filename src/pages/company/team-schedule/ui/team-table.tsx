import { useTranslation } from "react-i18next";

import { usePreferencesStore } from "@/shared/config";
import { entryName } from "@/shared/i18n";
import { cn } from "@/shared/lib/cn";
import { Avatar } from "@/shared/ui/avatar";
import { bands, DayBlock, type SchedulePerson, useDayWords } from "@/widgets/schedule-day";

interface TeamProps {
  /** The day a link names. */
  marked?: string;
  people: readonly SchedulePerson[];
  dates: readonly string[];
  today: string;
}

export function PersonName({ person, wrap }: { person: SchedulePerson; wrap?: boolean }) {
  // A table row keeps one line each; a narrow list shows the whole name.
  const line = cn("block", wrap ? "break-words" : "truncate");
  const locale = usePreferencesStore((state) => state.locale);
  return (
    <span className="flex min-w-0 items-center gap-2.5">
      <Avatar size="sm" alt={person.name} className="rounded-full" />
      <span className="min-w-0">
        <span className={cn(line, "text-sm font-medium")}>{person.name}</span>
        {person.department && (
          <span className={cn(line, "text-xs font-normal text-[var(--color-text-muted)]")}>
            {entryName(person.department, locale)}
          </span>
        )}
      </span>
    </span>
  );
}

/** People down, seven days across, equal neighbouring days joined into one band. */
export function TeamTable({ people, dates, today, marked }: TeamProps) {
  const { t } = useTranslation("schedule");
  const words = useDayWords();
  return (
    <table className="w-full table-fixed border-separate border-spacing-0 max-lg:hidden">
      {/* Today is tinted down the whole table. */}
      <colgroup>
        <col className="w-44" />
        {dates.map((date) => (
          <col
            key={date}
            className={cn(
              date === today && "bg-[color-mix(in_srgb,var(--color-primary)_5%,transparent)]",
            )}
          />
        ))}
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
              <PersonName person={person} />
            </th>
            {bands(person.days).map(({ day, span }) => {
              const last = person.days[person.days.indexOf(day) + span - 1] ?? day;
              return (
                <td
                  key={day.date}
                  colSpan={span}
                  className="h-[62px] border-t border-[var(--color-border)] px-0.5 py-2"
                >
                  <span className="sr-only">
                    {span > 1
                      ? t("team.span", {
                          from: words.fullDate(day.date),
                          to: words.fullDate(last.date),
                        })
                      : words.fullDate(day.date)}
                  </span>
                  <DayBlock
                    description={words.describe(day, person.branch?.publicId)}
                    variant="band"
                    strong={day.changed}
                    className="h-full"
                  />
                </td>
              );
            })}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
