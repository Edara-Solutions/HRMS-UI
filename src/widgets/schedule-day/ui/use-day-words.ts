import { useTranslation } from "react-i18next";

import { useShiftWords } from "@/features/company-shifts";
import { usePreferencesStore } from "@/shared/config";
import { entryName } from "@/shared/i18n";
import { dateFormatterFor } from "@/shared/ui/date-picker";

import { daysBetween, type ScheduleDay, toneOf } from "../model/day";

export type ReasonKind = "holiday" | "changed" | "corrected" | "clock" | "night";

/** A schedule day in words: the one wording every screen that shows a day takes. */
export function useDayWords() {
  const { t } = useTranslation("schedule");
  const locale = usePreferencesStore((state) => state.locale);
  const { time, range, shortDuration } = useShiftWords();

  const list = (parts: readonly string[]) =>
    parts.reduce((first, second) => (first ? t("list", { first, second }) : second), "");

  const dateFormat = (
    name: string,
    options: Intl.DateTimeFormatOptions,
  ): ((date: string) => string) => {
    const format = dateFormatterFor(locale, `schedule-${name}`, {
      ...options,
      timeZone: "UTC",
      numberingSystem: "latn",
    });
    return (date) => format.format(new Date(`${date}T00:00:00Z`)).replace(",", "");
  };
  const fullDate = dateFormat("full", { weekday: "long", day: "numeric", month: "long" });
  const shortDate = dateFormat("short", { weekday: "short", day: "numeric", month: "short" });

  /** "Today" and "Tomorrow", else the date. */
  const nearDate = (date: string, today: string) => {
    const away = daysBetween(today, date);
    if (away === 0) return t("day.today");
    return away === 1 ? t("day.tomorrow") : shortDate(date);
  };

  function describe(day: ScheduleDay) {
    const tone = toneOf(day);
    const working = tone === "onsite" || tone === "remote";
    const label = t(`day.${tone}`);
    const place =
      tone === "onsite" && day.branch
        ? t("day.placeAt", { place: label, branch: entryName(day.branch, locale) })
        : label;
    const periods = day.periods.map((period) => ({
      start: time(period.start),
      end: time(period.end),
      text: range(period),
      note: period.startsNextDay ? t("day.startsNext") : null,
    }));
    const reasons: { kind: ReasonKind; text: string }[] = [
      ...day.holidays.map((holiday) => ({
        kind: "holiday" as const,
        text: entryName(holiday, locale),
      })),
      ...(day.changed ? [{ kind: "changed" as const, text: t("day.changed") }] : []),
      ...(day.corrected ? [{ kind: "corrected" as const, text: t("day.corrected") }] : []),
      ...(day.clockChanged ? [{ kind: "clock" as const, text: t("day.clock") }] : []),
      ...(day.periods.some((period) => period.endsNextDay)
        ? [{ kind: "night" as const, text: t("day.night") }]
        : []),
    ];
    const said = list([
      ...periods.flatMap(({ text, note }) => (note ? [text, note] : [text])),
      working ? place : label,
      ...reasons.map(({ kind, text }) =>
        kind === "holiday" ? t("day.holiday", { name: text }) : text,
      ),
    ]);
    return { tone, working, label, place, periods, reasons, said };
  }

  return {
    describe,
    list,
    nearDate,
    fullDate,
    shortDate,
    dayNumber: dateFormat("number", { day: "numeric" }),
    longWeekday: dateFormat("weekday", { weekday: "long" }),
    shortWeekday: dateFormat("weekday-short", { weekday: "short" }),
    /** For a phone's seven columns, where Arabic has no short names, only letters. */
    columnWeekday: dateFormat("weekday-column", { weekday: locale === "ar" ? "narrow" : "short" }),
    weekRange: (from: string, to: string) =>
      dateFormatterFor(locale, "schedule-week", {
        day: "numeric",
        month: "long",
        timeZone: "UTC",
        numberingSystem: "latn",
      }).formatRange(new Date(`${from}T00:00:00Z`), new Date(`${to}T00:00:00Z`)),
    left: (minutes: number) => t("day.left", { time: shortDuration(minutes) }),
  };
}

export type DayDescription = ReturnType<ReturnType<typeof useDayWords>["describe"]>;
