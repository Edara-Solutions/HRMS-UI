import { useTranslation } from "react-i18next";

import type { ShiftDay } from "@/features/company-shifts";
import { useShiftWords } from "@/features/company-shifts";
import { useCompanyAccess } from "@/shared/api";
import { usePreferencesStore } from "@/shared/config";
import { cn } from "@/shared/lib/cn";
import { todayCalendarDate } from "@/shared/lib/format-date";
import { dateFormatterFor, DatePicker, parseDateValue } from "@/shared/ui/date-picker";

import { previewDays } from "../model/rotation-preview";
import { NightMark } from "./night-mark";

interface RotationPreviewProps {
  days: ShiftDay[];
  /** The first day being tried; the Company's today until one is chosen. */
  chosen: string | undefined;
  onChoose: (date: string | undefined) => void;
}

/** Two weeks of real dates for a cycle. The first day is only tried out here, never saved. */
export function RotationPreview({ days, chosen, onChoose }: RotationPreviewProps) {
  const { t } = useTranslation(["organization", "common"]);
  const words = useShiftWords();
  const access = useCompanyAccess();
  const locale = usePreferencesStore((state) => state.locale);
  const today = todayCalendarDate(access.user?.companyTimeZone);
  const first = chosen ?? today;
  // Western digits, as in the day numbers and times beside the dates.
  const dates = dateFormatterFor(locale, "cycle-date", {
    weekday: "short",
    day: "numeric",
    month: "short",
    numberingSystem: "latn",
  });
  const muted = "text-[var(--color-text-muted)]";
  return (
    <section className="@container space-y-2" aria-labelledby="rotation-preview-title">
      <h2 id="rotation-preview-title" className="text-sm font-semibold">
        {t("shifts.preview.title")}
      </h2>
      <div className="w-44">
        <DatePicker
          id="rotation-first-day"
          label={t("shifts.preview.first")}
          locale={locale}
          numberingSystem="latn"
          today={today}
          value={first}
          onChange={onChoose}
          text={{
            description: t("shifts.preview.pick"),
            previousMonth: t("common:datePicker.previousMonth"),
            nextMonth: t("common:datePicker.nextMonth"),
            clear: t("shifts.preview.today"),
            cancel: t("common:datePicker.cancel"),
            apply: t("common:datePicker.apply"),
          }}
        />
      </div>
      <ol
        aria-label={t("shifts.preview.title")}
        className="grid rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] px-4 py-1 text-[13px] @2xl:grid-flow-col @2xl:grid-cols-2 @2xl:grid-rows-7 @2xl:gap-x-8"
      >
        {previewDays(first, days.length).map(({ date, day }) => {
          const shiftDay = days[day];
          return (
            <li key={date} className="flex flex-wrap items-baseline gap-x-3 py-1.5">
              <span className="w-32 whitespace-nowrap font-semibold">
                {dates.format(parseDateValue(date))}
              </span>
              <span className={cn("w-14", muted)}>{words.dayName(day, "rotation")}</span>
              {shiftDay && (
                <span className={cn("tabular-nums", shiftDay.kind === "off" && muted)}>
                  <NightMark day={shiftDay} />
                  {words.placed(words.hours(shiftDay), shiftDay.kind === "remote")}
                </span>
              )}
            </li>
          );
        })}
      </ol>
      <p className={cn("text-xs", muted)}>{t("shifts.preview.only")}</p>
    </section>
  );
}
