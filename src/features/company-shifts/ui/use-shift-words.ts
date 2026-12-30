import { useTranslation } from "react-i18next";

import { usePreferencesStore } from "@/shared/config";
import { dateFormatterFor } from "@/shared/ui/date-picker";
import { toTwelveHour } from "@/shared/ui/time-picker";

import {
  type DayKind,
  endsAtMidnight,
  endsNextDay,
  groupDays,
  isNight,
  type Period,
  type Repeats,
  type ShiftDay,
  summarizeDays,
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
  const shortDuration = (total: number) => {
    const hours = Math.floor(total / 60);
    const minutes = total % 60;
    if (!minutes) return t("shifts.length.hours", { hours });
    return hours
      ? t("shifts.length.hoursMinutes", { hours, minutes })
      : t("shifts.length.minutes", { minutes });
  };

  const range = ({ start, end }: Period) => t("shifts.range", { from: time(start), to: time(end) });

  /** "22:00 to 06:00, ends the next day", or "Off". `say` words one period's times. */
  function hoursSaid(day: ShiftDay, say: typeof range) {
    if (day.kind === "off") return t("shifts.kind.off");
    return day.periods
      .map((period) => {
        const note = endsNextDay(period)
          ? t("shifts.endsNextDay")
          : endsAtMidnight(period)
            ? t("shifts.endsAtMidnight")
            : null;
        return note ? `${say(period)}${t("shifts.listSeparator")}${note}` : say(period);
      })
      .join(t("shifts.listSeparator"));
  }

  const hours = (day: ShiftDay) => hoursSaid(day, range);

  /** "Monday 8 Feb 2027", or without the weekday "8 Feb 2027"; digits as the times beside it. */
  const date = (value: string, weekday = false, year = true) =>
    dateFormatterFor(locale, `shift-${weekday ? "day-" : ""}date${year ? "" : "-short"}`, {
      weekday: weekday ? "long" : undefined,
      day: "numeric",
      month: "short",
      year: year ? "numeric" : undefined,
      numberingSystem: "latn",
    })
      .format(new Date(`${value}T00:00:00`))
      .replace(",", "");

  /** The dates of a period, as seen from `today`. */
  function dates(startsOn: string, endsOn: string | null, today: string) {
    const from = date(startsOn);
    const running = startsOn <= today;
    if (endsOn === null) {
      return running ? t("shifts.hours.fromToday") : t("shifts.hours.from", { from });
    }
    if (endsOn === startsOn) {
      return from;
    }
    const to = date(endsOn);
    return running ? t("shifts.hours.fromTodayTo", { to }) : t("shifts.hours.span", { from, to });
  }

  /** "Sunday to Thursday", or each name of days that are not in a row. */
  function dayNames(days: number[], repeats: Repeats) {
    const [first = 0] = days;
    const last = days.at(-1) ?? first;
    if (days.length > 2 && last - first === days.length - 1) {
      return t("shifts.range", { from: dayName(first, repeats), to: dayName(last, repeats) });
    }
    return days.map((day) => dayName(day, repeats)).join(t("shifts.listSeparator"));
  }

  const placed = (text: string, remote: boolean) =>
    remote ? `${text} (${t("shifts.kind.remote")})` : text;

  /** "9 hours", or "9 h 30 min" when not whole. */
  const duration = (minutes: number) =>
    minutes % 60 ? shortDuration(minutes) : t("shifts.summary.hours", { count: minutes / 60 });

  /** "40 hours a week", or a Rotation's "37 h 20 min a week on average". */
  function total(days: ShiftDay[], repeats: Repeats) {
    const cycle = summarizeDays(days).minutes;
    const minutes = repeats === "week" ? cycle : Math.round((cycle * 7) / days.length);
    return t(repeats === "week" ? "shifts.summary.aWeek" : "shifts.summary.onAverage", {
      total: duration(minutes),
    });
  }

  /** The times alone, for where the words around them already say which are nights. */
  const times = (day: ShiftDay) =>
    day.kind === "off" ? "" : day.periods.map(range).join(t("shifts.listSeparator"));
  const shared = (days: ShiftDay[], say: (day: ShiftDay) => string) => {
    const [one, ...others] = new Set(days.map(say));
    return others.length ? null : one;
  };

  const daysOff = (days: ShiftDay[]) => {
    const { off } = summarizeDays(days);
    return off ? [t("shifts.summary.off", { count: off })] : [];
  };

  /** "2 days on 07:00 to 19:00, 2 nights on 19:00 to 07:00, 4 days off". */
  function daysAndNights(days: ShiftDay[], byDay: number, nights: number, shown: string[]) {
    const [dayHours, nightHours] = shown;
    return [
      ...(byDay ? [`${t("shifts.rotation.on", { count: byDay })} ${dayHours}`] : []),
      `${t("shifts.rotation.nights", { count: nights })} ${nightHours}`,
      ...daysOff(days),
    ];
  }

  /** "4 days on, 2 days off, 09:00 to 17:00", ending in the hours or that they differ. */
  function countsThenHours(days: ShiftDay[], byDay: number, nights: number) {
    const worked = days.filter((day) => day.kind !== "off");
    const one = shared(worked, hours);
    return [
      ...(byDay || !nights ? [t("shifts.rotation.on", { count: byDay })] : []),
      ...(nights ? [t("shifts.rotation.nights", { count: nights })] : []),
      ...daysOff(days),
      ...(worked.length ? [!nights && one ? one : t("shifts.rotation.differentHours")] : []),
    ];
  }

  /** A cycle is too long to list day by day. */
  function cyclePattern(days: ShiftDay[]) {
    const worked = days.filter((day) => day.kind !== "off");
    const nights = worked.filter(isNight);
    const byDay = worked.filter((day) => !isNight(day));
    const dayHours = shared(byDay, times);
    const nightHours = shared(nights, times);
    const parts =
      nights.length && dayHours !== null && nightHours !== null
        ? daysAndNights(days, byDay.length, nights.length, [dayHours ?? "", nightHours ?? ""])
        : countsThenHours(days, byDay.length, nights.length);
    const remote = worked.length > 0 && worked.every((day) => day.kind === "remote");
    return placed(parts.join(t("shifts.listSeparator")), remote);
  }

  /** "Sunday to Thursday 09:00 to 17:00", or a Rotation's days on and off. */
  function pattern(days: ShiftDay[], repeats: Repeats) {
    if (repeats === "rotation") return cyclePattern(days);
    return groupDays(days)
      .map(({ from, to, day }) => {
        const first = dayName(from);
        const names = from === to ? first : t("shifts.range", { from: first, to: dayName(to) });
        return placed(`${names} ${hours(day)}`, day.kind === "remote");
      })
      .join(t("shifts.groupSeparator"));
  }

  return {
    date,
    dates,
    dayName,
    /** The weekday a date falls on. */
    weekdayOf: (value: string) => weekday(new Date(`${value}T00:00:00`).getDay(), "long"),
    dayNames,
    shortDayName: (day: number) => weekday(day, "short"),
    initialDayName: (day: number) => weekday(day, "narrow"),
    kind: (kind: DayKind) => t(`shifts.kind.${kind}`),
    hours,
    /** The same beside "instead of", where "from" and "to" would be said twice. */
    comparedHours: (day: ShiftDay) =>
      hoursSaid(day, ({ start, end }) =>
        t("shifts.will.range", { from: time(start), to: time(end) }),
      ),
    range,
    time,
    shortDuration,
    duration,
    total,
    /** A mark on the 24-hour scale: "06:00", or "6 AM". */
    hourMark: (hour: number) => {
      const value = `${String(hour % 24).padStart(2, "0")}:00`;
      return clock === "12h" ? twelveHour(value).replace(":00", "") : value;
    },
    pattern,
    placed,
    dayCount: (count: number) => t("shifts.dayCount", { count }),
    summary(days: ShiftDay[], repeats: Repeats) {
      if (repeats === "rotation") return `${pattern(days, repeats)}. ${total(days, repeats)}.`;
      const { working, off } = summarizeDays(days);
      const parts = [
        total(days, repeats),
        t("shifts.summary.working", { count: working }),
        t("shifts.summary.off", { count: off }),
      ];
      return `${parts.join(t("shifts.listSeparator"))}.`;
    },
  };
}
