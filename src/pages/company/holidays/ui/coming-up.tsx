import { useTranslation } from "react-i18next";

import { usePreferencesStore } from "@/shared/config";
import { entryName } from "@/shared/i18n";
import { cn } from "@/shared/lib/cn";

import type { Holiday } from "../api/holidays";
import { comingHolidays, dayCount } from "../model/calendar";
import { shortDate } from "../model/format";

interface ComingUpProps {
  year: number;
  today: string;
  holidays: readonly Holiday[];
  onOpen: (holiday: Holiday) => void;
}

const COMING_SHOWN = 6;

export function ComingUp({ year, today, holidays, onOpen }: ComingUpProps) {
  const { t } = useTranslation("holidays");
  const locale = usePreferencesStore((state) => state.locale);
  const coming = comingHolidays(holidays, today).slice(0, COMING_SHOWN);
  return (
    <section aria-labelledby="holidays-next">
      <h2 id="holidays-next" className="mb-3 text-[13.5px] font-semibold">
        {t("next")}
      </h2>
      {coming.length === 0 ? (
        <p className="text-sm text-[var(--color-text-muted)]">{t("nextNone", { year })}</p>
      ) : (
        <ul className="divide-y divide-[var(--color-border)]">
          {coming.map((holiday) => (
            <li key={holiday.publicId}>
              <button
                type="button"
                onClick={() => onOpen(holiday)}
                className="grid w-full cursor-pointer grid-cols-[82px_minmax(0,1fr)] gap-2 py-2.5 text-start hover:bg-[var(--color-surface-2)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--color-primary)]"
              >
                <span className="text-[13px] tabular-nums text-[var(--color-text-muted)]">
                  {shortDate(holiday.startsOn, locale)}
                </span>
                <span className="min-w-0">
                  <span className="block break-words text-[13.5px] font-semibold">
                    <bdi>{entryName(holiday, locale)}</bdi>
                  </span>
                  <span className="block text-xs text-[var(--color-text-muted)]">
                    {t("days", { count: dayCount(holiday.startsOn, holiday.endsOn) })}
                    {!holiday.wholeCompany &&
                      ` · ${holiday.branches.map((branch) => entryName(branch, locale)).join(", ")}`}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-4 hidden text-xs text-[var(--color-text-muted)] md:block">{t("hint")}</p>
      <ul className="mt-4 flex flex-wrap gap-x-4 gap-y-1 text-xs text-[var(--color-text-muted)]">
        {(
          [
            ["key.all", "bg-[var(--color-primary-fill)]"],
            ["key.some", "bg-[var(--color-primary-soft)]"],
            ["key.past", "bg-[var(--color-surface-2)]"],
          ] as const
        ).map(([key, fill]) => (
          <li key={key} className="flex items-center gap-1.5">
            <span aria-hidden="true" className={cn("h-2.5 w-4 rounded-[3px]", fill)} />
            {t(key)}
          </li>
        ))}
      </ul>
    </section>
  );
}
