import { useTranslation } from "react-i18next";

import { ReasonMarks, type ScheduleDay, useDayWords } from "@/widgets/schedule-day";

/** Under the narrow calendar: what is not ordinary this week, in words. */
export function SpecialDays({ days, today }: { days: readonly ScheduleDay[]; today: string }) {
  const { t } = useTranslation("schedule");
  const words = useDayWords();
  const special = days.flatMap((day) => {
    const said = words.describe(day);
    const plain = !said.reasons.length && said.tone !== "none" && said.tone !== "outside";
    return plain ? [] : [{ day, ...said }];
  });
  if (!special.length) return null;
  return (
    <ul aria-label={t("week.special")} className="md:hidden">
      {special.map(({ day, tone, label, reasons }) => (
        <li
          key={day.date}
          className="flex min-h-11 items-center justify-between gap-3 border-t border-[var(--color-border)] py-2 text-sm"
        >
          <span className="min-w-0">
            {(tone === "none" || tone === "outside") && <span className="block">{label}</span>}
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
