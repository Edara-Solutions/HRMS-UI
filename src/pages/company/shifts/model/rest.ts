import type { ShiftDay } from "./shift-week";
import { minuteOfDay, MINUTES_PER_DAY, span } from "./time";

/** Less rest than this between two working days is worth saying. Advice, not a rule. */
export const MINIMUM_REST_HOURS = 11;

export interface Rest {
  day: number;
  next: number;
  minutes: number;
}

/**
 * The rest after each working day that another follows at once. The days repeat, so the last is
 * followed by the first. Hours that are missing or run into each other give none.
 */
export function restBetweenDays(days: ShiftDay[]): Rest[] {
  return days.flatMap((day, index) => {
    const next = (index + 1) % days.length;
    const following = days[next];
    if (day.kind === "off" || !following || following.kind === "off") return [];
    const last = day.periods.at(-1);
    const ending = last && span(last);
    const first = following.periods[0];
    if (!ending || !first?.start) return [];
    const minutes = MINUTES_PER_DAY + minuteOfDay(first.start) - ending.to;
    return minutes < 0 ? [] : [{ day: index, next, minutes }];
  });
}

/** The rests under the least, shortest first. */
export const shortRests = (days: ShiftDay[]): Rest[] =>
  restBetweenDays(days)
    .filter((rest) => rest.minutes < MINIMUM_REST_HOURS * 60)
    .sort((a, b) => a.minutes - b.minutes);
