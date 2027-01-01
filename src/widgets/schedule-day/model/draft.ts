import { DAY_HOURS } from "@/features/company-shifts";

import type { DayValues } from "../ui/day-fields";
import type { ScheduleDay } from "./day";

const hoursOf = (day: ScheduleDay) => day.periods.map(({ start, end }) => ({ start, end }));

/** What the form opens with: the day as it is, or ordinary hours for one with no schedule. */
export function draftOf(day: ScheduleDay): DayValues {
  if (day.kind === "work") return { dayKind: day.place ?? "onsite", periods: hoursOf(day) };
  if (day.kind === "no-schedule") return { dayKind: "onsite", periods: [{ ...DAY_HOURS }] };
  return { dayKind: "off", periods: [] };
}

/** The change to ask for: `null` while it is unfinished or says what the day already does. */
export function changeOf(day: ScheduleDay, { dayKind, periods }: DayValues) {
  const { date } = day;
  if (dayKind === "off")
    return day.kind === "day-off" || day.kind === "holiday" ? null : { date, kind: dayKind };
  if (!periods.length || periods.some(({ start, end }) => !start || !end)) return null;
  const same =
    day.kind === "work" &&
    day.place === dayKind &&
    JSON.stringify(hoursOf(day)) === JSON.stringify(periods);
  return same ? null : { date, kind: dayKind, periods };
}

/** What of a day someone else could change under the form. */
export const stateOf = (day: ScheduleDay) =>
  JSON.stringify([day.kind, day.place, hoursOf(day), day.records?.dayChangePublicId ?? null]);
