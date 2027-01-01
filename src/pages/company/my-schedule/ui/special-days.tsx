import { useTranslation } from "react-i18next";

import { cn } from "@/shared/lib/cn";
import { ReasonMarks, type ScheduleDay, useDayWords } from "@/widgets/schedule-day";

interface SpecialDaysProps {
  days: readonly ScheduleDay[];
  today: string;
  /** On a computer too, when a block is too short for its words. */
  always: boolean;
}

/** Under the narrow calendar: what is not ordinary this week, in words. */
export function SpecialDays({ days, today, always }: SpecialDaysProps) {
  const { t } = useTranslation("schedule");
  const words = useDayWords();
  const special = days.flatMap((day) => {
    const said = words.describe(day);
    const remote = always && said.tone === "remote";
    const plain =
      !remote && !said.reasons.length && said.tone !== "none" && said.tone !== "outside";
    return plain ? [] : [{ day, ...said }];
  });
  if (!special.length) return null;
  return (
    <ul aria-label={t("week.special")} className={cn(!always && "md:hidden")}>
      {special.map(({ day, tone, label, reasons }) => (
        <li
          key={day.date}
          className="flex min-h-11 items-center justify-between gap-3 border-t border-[var(--color-border)] py-2 text-sm"
        >
          <span className="min-w-0">
            {(tone === "none" || tone === "outside" || (always && tone === "remote")) && (
              <span className="block">{label}</span>
            )}
            <ReasonMarks reasons={reasons} />
          </span>
          <span className="shrink-0 text-[var(--color-text-muted)]">
            {words.nearDate(day.date, today)}
          </span>
        </li>
      ))}
    </ul>
  );
}
