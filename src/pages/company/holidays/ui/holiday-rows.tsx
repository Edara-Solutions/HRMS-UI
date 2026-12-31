import { useTranslation } from "react-i18next";

import { usePreferencesStore } from "@/shared/config";
import { entryName } from "@/shared/i18n";

import type { Holiday } from "../api/holidays";
import { dayCount } from "../model/calendar";
import { shortDate } from "../model/format";

interface HolidayRowsProps {
  holidays: readonly Holiday[];
  onOpen: (holiday: Holiday) => void;
}

/** Holidays to open, each with its first day, name, length and Branches. */
export function HolidayRows({ holidays, onOpen }: HolidayRowsProps) {
  const { t } = useTranslation("holidays");
  const locale = usePreferencesStore((state) => state.locale);
  return (
    <ul className="divide-y divide-[var(--color-border)]">
      {holidays.map((holiday) => (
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
                {holiday.addedByCorrection && ` · ${t("corrected")}`}
              </span>
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}
