import { useTranslation } from "react-i18next";

import { useCompanyAccess, type WorkClash } from "@/shared/api";
import { todayCalendarDate } from "@/shared/lib/format-date";

import { useShiftWords } from "./use-shift-words";

type Work = WorkClash["earlier"];

/** Overlapping work in the reader's language, naming nobody's gender. */
export function useClashWords() {
  const { t } = useTranslation("organization");
  const words = useShiftWords();
  const thisYear = todayCalendarDate(useCompanyAccess().user?.companyTimeZone).slice(0, 4);
  /** "Tuesday 29 Dec", with the year only when it is not the Company's current one. */
  const day = (date: string) => words.date(date, true, !date.startsWith(thisYear));
  const period = ({ start, end }: Work) =>
    t(start.date === end.date ? "shifts.clash.period" : "shifts.clash.periodNextDay", {
      from: words.time(start.time),
      to: words.time(end.time),
    });
  /** The new period starts too soon: when the work before it ends. */
  const later = (name: string, { earlier, later }: WorkClash) =>
    t("shifts.clash.later", {
      name,
      time: words.time(later.start.time),
      day: day(later.start.date),
      weekday: words.weekdayOf(earlier.start.date),
      end: words.time(earlier.end.time),
    });
  /** The new period runs too long: when the work after it starts. */
  const earlier = (name: string, { earlier, later }: WorkClash) =>
    t("shifts.clash.earlier", {
      name,
      end: words.time(earlier.end.time),
      day: day(earlier.end.date),
      time: words.time(later.start.time),
    });
  const both = (name: string, { earlier, later }: WorkClash) =>
    t("shifts.clash.both", {
      name,
      earlier: period(earlier),
      later: period(later),
      earlierDay: day(earlier.start.date),
      laterDay: day(later.start.date),
    });
  const said = { earlier, later, both };
  return {
    day,
    /** Why one person cannot work what was asked. */
    sentence: (name: string, clash: WorkClash) => said[clash.changed](name, clash),
    short: ({ overlap }: WorkClash) =>
      t("shifts.clash.short", { day: day(overlap.start.date), period: period(overlap) }),
  };
}
