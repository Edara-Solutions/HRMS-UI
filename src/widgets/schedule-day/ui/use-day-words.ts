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

  /** `homeBranch` is the person's Branch now, which a small block leaves unsaid. */
  function describe(day: ScheduleDay, homeBranch?: string | null) {
    const tone = toneOf(day);
    const working = tone === "onsite" || tone === "remote";
    const label = t(`day.${tone}`);
    const place =
      tone === "onsite" && day.branch
        ? t("day.placeAt", { place: label, branch: entryName(day.branch, locale) })
        : label;
    const elsewhere = tone === "onsite" && (day.branch?.publicId ?? null) !== (homeBranch ?? null);
    const periods = day.periods.map((period) => ({
      start: time(period.start),
      end: time(period.end),
      text: range(period),
      note: period.startsNextDay ? t("day.startsNext") : null,
    }));
    const reason = (kind: ReasonKind, text: string, short = text) => ({ kind, text, short });
    const reasons = [
      ...day.holidays.map((holiday) => reason("holiday", entryName(holiday, locale))),
      ...(day.changed ? [reason("changed", t("day.changed"), t("day.changedShort"))] : []),
      ...(day.corrected ? [reason("corrected", t("day.corrected"))] : []),
      ...(day.clockChanged ? [reason("clock", t("day.clock"), t("day.clockShort"))] : []),
      ...(day.periods.some((period) => period.endsNextDay)
        ? [reason("night", t("day.night"), t("day.nightShort"))]
        : []),
    ];
    const said = list([
      ...periods.flatMap(({ text, note }) => (note ? [text, note] : [text])),
      working ? place : label,
      ...reasons.map(({ kind, text }) =>
        kind === "holiday" ? t("day.holiday", { name: text }) : text,
      ),
    ]);
    // A small block names the Branch only when it is not the usual one.
    const blockPlace = elsewhere ? place : label;
    return { tone, working, label, place, blockPlace, elsewhere, periods, reasons, said };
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
