import { z } from "zod";

import { minuteOfDay, MINUTES_PER_DAY } from "@/features/company-shifts";
import type { companyScheduleOperations, OperationResult } from "@/shared/api";

export type SchedulePerson = OperationResult<
  typeof companyScheduleOperations.teamSchedule
>["items"][number];
export type ScheduleDay = SchedulePerson["days"][number];
export type SchedulePeriod = ScheduleDay["periods"][number];

export type DayTone = "onsite" | "remote" | "off" | "none" | "outside";

const DAY = 86_400_000;
const MINUTE = 60_000;

export function toneOf(day: ScheduleDay): DayTone {
  if (day.kind === "work") return day.place === "remote" ? "remote" : "onsite";
  if (day.kind === "no-schedule") return "none";
  return day.kind === "outside-employment" ? "outside" : "off";
}

const at = (date: string) => Date.parse(`${date}T00:00:00Z`);

export const addDays = (date: string, days: number) =>
  new Date(at(date) + days * DAY).toISOString().slice(0, 10);

export const daysBetween = (from: string, to: string) => Math.round((at(to) - at(from)) / DAY);

export const weekOf = (from: string) => Array.from({ length: 7 }, (_, day) => addDays(from, day));

/** A period on its own day's scale, where past midnight goes on counting. */
export function blockMinutes(period: SchedulePeriod) {
  const start = minuteOfDay(period.start) + (period.startsNextDay ? MINUTES_PER_DAY : 0);
  const end = minuteOfDay(period.end) + (period.endsNextDay ? MINUTES_PER_DAY : 0);
  return { start, end };
}

/** Whole hours that hold every period of the days, and at least `from` to `to`. */
export function scaleOf(days: readonly ScheduleDay[], { from, to }: { from: number; to: number }) {
  const blocks = days.flatMap((day) => day.periods.map(blockMinutes));
  return [
    Math.min(from, ...blocks.map(({ start }) => Math.floor(start / 60))),
    Math.max(to, ...blocks.map(({ end }) => Math.ceil(end / 60))),
  ] as const;
}

/** Work still ahead in the day, in minutes; `null` once none is. */
export function minutesLeft(day: ScheduleDay, now: number): number | null {
  const left = day.periods.reduce(
    (total, { startsAt, endsAt }) =>
      total + Math.max(0, Date.parse(endsAt) - Math.max(now, Date.parse(startsAt))),
    0,
  );
  return left > 0 ? Math.ceil(left / MINUTE) : null;
}

const wallFormats = new Map<string, Intl.DateTimeFormat>();

/** What the clock on the wall reads, on the scale of the day `date`. */
function wallMinute(date: string, now: number, timeZone: string) {
  let format = wallFormats.get(timeZone);
  if (!format) {
    format = new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    });
    wallFormats.set(timeZone, format);
  }
  const parts = new Map(format.formatToParts(now).map(({ type, value }) => [type, value]));
  const today = `${parts.get("year")}-${parts.get("month")}-${parts.get("day")}`;
  const time = `${parts.get("hour")}:${parts.get("minute")}`;
  return daysBetween(date, today) * MINUTES_PER_DAY + minuteOfDay(time);
}

/**
 * Where the present falls on a working day's scale, which follows the wall clock. Counting the
 * minutes passed since the start would be an hour out after the clocks change.
 */
export function minuteNow(day: ScheduleDay, now: number): number | null {
  const [first] = day.periods;
  if (!first) return null;
  if (day.timeZone) return wallMinute(day.date, now, day.timeZone);
  return blockMinutes(first).start + Math.floor((now - Date.parse(first.startsAt)) / MINUTE);
}

export const isRunning = (day: ScheduleDay, now: number) =>
  day.periods.some(
    ({ startsAt, endsAt }) => Date.parse(startsAt) <= now && now < Date.parse(endsAt),
  );

/** The hours a week's calendar covers unless its days reach further. */
export const CALENDAR_HOURS = { from: 7, to: 20 } as const;
/** The calendar column's height on a computer and a phone, and what each line in a block takes. */
const COLUMN = 320;
const NARROW_COLUMN = 288;
const PLACE = 18;
const REASON = 17;
/** Two times in a block; on the 12-hour clock each may take two lines. */
const times = ({ twelve, wide }: CalendarRoom) => (twelve ? (wide ? 72 : 84) : 52);

const reasonCount = (day: ScheduleDay) =>
  day.holidays.length +
  [
    day.changed,
    day.corrected,
    day.clockChanged,
    day.periods.some((period) => period.endsNextDay),
  ].filter(Boolean).length;

const heightOf = (period: SchedulePeriod, [lo, hi]: readonly [number, number], column: number) => {
  const { start, end } = blockMinutes(period);
  return ((end - start) / ((hi - lo) * 60)) * column;
};

/** The screen and clock that decide how much room a block's hours take and have. */
export interface CalendarRoom {
  /** The calendar has its computer height. */
  desk: boolean;
  /** Columns are wide enough for a 12-hour time on one line. */
  wide: boolean;
  twelve: boolean;
}

/** What two times take of a block, by its type size, and the least gap to see. */
const HOURS = 48;
const PHONE_HOURS = 42;
const WRAPPED_HOURS = 84;
const PHONE_WRAPPED_HOURS = 72;
const GAP = 4;

/** Whether the blocks of a split day stand apart, each holding its own hours. */
export function splitFits(
  day: ScheduleDay,
  [lo, hi]: readonly [number, number],
  { desk, wide, twelve }: CalendarRoom,
) {
  const column = desk ? COLUMN : NARROW_COLUMN;
  const wrapped = desk ? WRAPPED_HOURS : PHONE_WRAPPED_HOURS;
  const content = twelve && !wide ? wrapped : desk ? HOURS : PHONE_HOURS;
  let clear = 0;
  return day.periods.every((period) => {
    const from = (blockMinutes(period).start - lo * 60) / ((hi - lo) * 60);
    // A block that would pass the foot of the column is held to it.
    const height = Math.max(heightOf(period, [lo, hi], column), content);
    const top = Math.min(from * column, column - height);
    const fits = top >= clear;
    clear = top + height + GAP;
    return fits;
  });
}

/** Whether the block of a day's period is tall enough for its words beside its hours. */
export function blockFits(
  day: ScheduleDay,
  index: number,
  scale: readonly [number, number],
  room: CalendarRoom,
) {
  const period = day.periods[index];
  if (!period) return true;
  // A split day's blocks are short, so their place counts the lines it may wrap to.
  const places = day.periods.length > 1 ? (room.wide ? 2 : 3) : 1;
  const words = places * PLACE + (index === 0 ? reasonCount(day) * REASON : 0);
  // The 12-hour block is judged by the phone's shorter column.
  const column = room.desk && !room.twelve ? COLUMN : NARROW_COLUMN;
  return heightOf(period, scale, column) >= times(room) + words;
}

/** Whether every block of the week has room for its words. */
export function hoursFit(days: readonly ScheduleDay[], room: CalendarRoom) {
  const scale = scaleOf(days, CALENDAR_HOURS);
  return days.every(
    (day) =>
      splitFits(day, scale, room) &&
      day.periods.every((_, index) => blockFits(day, index, scale, room)),
  );
}

/** A date from an address, within the years the screens can count across. */
export const scheduleDate = z
  .string()
  .date()
  .refine((date) => date >= "1970-01-01" && date < "9999-01-01")
  .optional()
  .catch(undefined);

export const firstHoliday = (days: readonly ScheduleDay[]) =>
  days.find((day) => day.holidays.length > 0);

export type ComingKind = "changed" | "off" | "holiday";

const comingTests: Record<ComingKind, (day: ScheduleDay) => boolean> = {
  changed: (day) => day.changed,
  off: (day) => day.kind === "day-off",
  holiday: (day) => day.holidays.length > 0,
};
const comingKinds: readonly ComingKind[] = ["changed", "off", "holiday"];

/** The first changed day, day off and Holiday after today. */
export function comingUp(days: readonly ScheduleDay[], today: string) {
  const ahead = days.filter((day) => day.date > today);
  return comingKinds.flatMap((what) => {
    const day = ahead.find(comingTests[what]);
    return day ? [{ what, day, away: daysBetween(today, day.date) }] : [];
  });
}

/** What two days must share to be shown as one. */
const look = (day: ScheduleDay) =>
  JSON.stringify([
    day.kind,
    day.place,
    day.periods.map(({ start, end, startsNextDay, endsNextDay }) => [
      start,
      end,
      startsNextDay,
      endsNextDay,
    ]),
    day.branch?.publicId ?? null,
    day.holidays.map(({ name }) => name),
    day.changed,
    day.corrected,
    day.clockChanged,
  ]);

export function bands(days: readonly ScheduleDay[]) {
  const joined: { day: ScheduleDay; span: number; look: string }[] = [];
  for (const day of days) {
    const last = joined.at(-1);
    const next = look(day);
    if (last?.look === next) last.span += 1;
    else joined.push({ day, span: 1, look: next });
  }
  return joined.map(({ day, span }) => ({ day, span }));
}
