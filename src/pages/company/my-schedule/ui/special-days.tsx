import { useTranslation } from "react-i18next";

import { cn } from "@/shared/lib/cn";
import { ReasonMarks, type ScheduleDay, useDayWords } from "@/widgets/schedule-day";

interface SpecialDaysProps {
  days: readonly ScheduleDay[];
  today: string;
  /** The person's Branch now. */
  homeBranch: string | null;
  /** On a computer too, when a block is too short for its words. */
  always: boolean;
}

/** Under the narrow calendar: what is not ordinary this week, in words. */
export function SpecialDays({ days, today, homeBranch, always }: SpecialDaysProps) {
  const { t } = useTranslation("schedule");
  const words = useDayWords();
  const special = days.flatMap((day) => {
    const said = words.describe(day, homeBranch);
    const unworked = said.tone === "none" || said.tone === "outside";
    // A short block may have no room to say where it is worked.
    const placed = always && (said.tone === "remote" || said.elsewhere);
    const line = unworked ? said.label : placed ? said.place : null;
    return line || said.reasons.length ? [{ day, line, reasons: said.reasons }] : [];
  });
  if (!special.length) return null;
  return (
    <ul aria-label={t("week.special")} className={cn(!always && "md:hidden")}>
      {special.map(({ day, line, reasons }) => (
        <li
          key={day.date}
          className="flex min-h-11 items-center justify-between gap-3 border-t border-[var(--color-border)] py-2 text-sm"
        >
          <span className="min-w-0">
            {line && <span className="block">{line}</span>}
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
