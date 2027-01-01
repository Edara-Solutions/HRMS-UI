import { useTranslation } from "react-i18next";

import { usePreferencesStore } from "@/shared/config";
import { cn } from "@/shared/lib/cn";
import { comingUp, type ScheduleDay, useDayWords } from "@/widgets/schedule-day";

interface ComingUpProps {
  /** From today, as far ahead as one read reaches. */
  days: readonly ScheduleDay[];
  today: string;
  /** The last date on screen, whose days a phone already shows. */
  shown: { from: string; to: string };
  onOpen: (date: string) => void;
}

/** Which of a language's plural forms a number of days takes. */
const plurals = {
  en: new Intl.PluralRules("en"),
  ar: new Intl.PluralRules("ar"),
};

export function ComingUp({ days, today, shown, onOpen }: ComingUpProps) {
  const { t } = useTranslation("schedule");
  const locale = usePreferencesStore((state) => state.locale);
  const words = useDayWords();
  const items = comingUp(days, today);
  if (!items.length) return null;
  const onScreen = (date: string) => date >= shown.from && date <= shown.to;
  return (
    <section
      aria-label={t("coming.title")}
      className={cn(
        "lg:col-start-2 lg:row-start-1",
        items.every(({ day }) => onScreen(day.date)) && "max-md:hidden",
      )}
    >
      <h2 className="pb-2 text-[13px] font-semibold text-[var(--color-text-muted)]">
        {t("coming.title")}
      </h2>
      <ul>
        {items.map(({ what, day, away }) => (
          <li
            key={what}
            className={cn(
              "border-t border-[var(--color-border)]",
              onScreen(day.date) && "max-md:hidden",
            )}
          >
            <button
              type="button"
              onClick={() => onOpen(day.date)}
              className="flex w-full cursor-pointer flex-col gap-0.5 py-2.5 text-start hover:bg-[var(--color-surface-2)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--color-primary)]"
            >
              <span className="flex justify-between gap-3 text-sm font-medium">
                <span>{t(`coming.${what}`)}</span>
                <span className="font-normal text-[var(--color-text-muted)]">
                  {away === 1
                    ? t("coming.tomorrow")
                    : t(`coming.in_${plurals[locale].select(away)}`, { count: away })}
                </span>
              </span>
              <span className="text-xs text-[var(--color-text-muted)]">
                {what === "holiday"
                  ? t("coming.holidayOn", {
                      name: words.describe(day).reasons[0]?.text,
                      date: words.fullDate(day.date),
                    })
                  : words.fullDate(day.date)}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
