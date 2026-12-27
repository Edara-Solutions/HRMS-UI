import { useTranslation } from "react-i18next";

import { usePreferencesStore } from "@/shared/config";
import { dateFormatterFor } from "@/shared/ui/date-picker";
import { toTwelveHour } from "@/shared/ui/time-picker";

import {
  type DayKind,
  endsNextDay,
  groupDays,
  type Repeats,
  type ShiftDay,
  summarizeWeek,
} from "../model/shift-week";

/** A Shift's days in the reader's language, on the clock they chose. */
export function useShiftWords() {
  const { t } = useTranslation("organization");
  const clock = usePreferencesStore((state) => state.clock);
  const locale = usePreferencesStore((state) => state.locale);

  const twelveHour = (value: string) =>
    toTwelveHour(value, t("shifts.clock.am"), t("shifts.clock.pm"));
  const time = (value: string) => {
    if (!value) return "--:--";
    return clock === "12h" ? twelveHour(value) : value;
  };
  /** 7 January 2024 was a Sunday. */
  const weekday = (day: number, width: "long" | "short" | "narrow") =>
    dateFormatterFor(locale, `weekday-${width}`, { weekday: width }).format(
      new Date(2024, 0, 7 + day),
    );
  const dayName = (day: number, repeats: Repeats = "week") =>
    repeats === "week" ? weekday(day, "long") : t("shifts.dayNumber", { number: day + 1 });
  const length = (total: number) => {
    const hours = Math.floor(total / 60);
    const minutes = total % 60;
    if (!minutes) return t("shifts.length.hours", { hours });
    return hours
      ? t("shifts.length.hoursMinutes", { hours, minutes })
      : t("shifts.length.minutes", { minutes });
  };

  /** "22:00 to 06:00, ends the next day", or "Off". */
  function hours(day: ShiftDay) {
    if (day.kind === "off") return t("shifts.kind.off");
    return day.periods
      .map((period) => {
        const range = t("shifts.range", { from: time(period.start), to: time(period.end) });
        return endsNextDay(period)
          ? `${range}${t("shifts.listSeparator")}${t("shifts.endsNextDay")}`
          : range;
      })
      .join(t("shifts.listSeparator"));
  }

  /** "40 hours a week", or a Rotation's "32 hours in 8 days". */
  function total(days: ShiftDay[], repeats: Repeats) {
    const { minutes } = summarizeWeek(days);
    const worked =
      minutes % 60 ? length(minutes) : t("shifts.summary.hours", { count: minutes / 60 });
    return repeats === "week"
      ? t("shifts.summary.aWeek", { total: worked })
      : t("shifts.summary.inDays", { total: worked, count: days.length });
  }

  return {
    dayName,
    shortDayName: (day: number) => weekday(day, "short"),
    initialDayName: (day: number) => weekday(day, "narrow"),
    kind: (kind: DayKind) => t(`shifts.kind.${kind}`),
    hours,
    length,
    total,
    /** A mark on the 24-hour scale: "06:00", or "6 AM". */
    hourMark: (hour: number) => {
      const value = `${String(hour % 24).padStart(2, "0")}:00`;
      return clock === "12h" ? twelveHour(value).replace(":00", "") : value;
    },
    /** "Sunday to Thursday 09:00 to 17:00". */
    pattern: (days: ShiftDay[], repeats: Repeats) =>
      groupDays(days)
        .map(({ from, to, day }) => {
          const first = dayName(from, repeats);
          const names =
            from === to ? first : t("shifts.range", { from: first, to: dayName(to, repeats) });
          const place = day.kind === "remote" ? ` (${t("shifts.kind.remote")})` : "";
          return `${names} ${hours(day)}${place}`;
        })
        .join(t("shifts.groupSeparator")),
    summary(days: ShiftDay[], repeats: Repeats) {
      const { working, off } = summarizeWeek(days);
      const parts = [
        total(days, repeats),
        t("shifts.summary.working", { count: working }),
        t("shifts.summary.off", { count: off }),
      ];
      return `${parts.join(t("shifts.listSeparator"))}.`;
    },
  };
}
