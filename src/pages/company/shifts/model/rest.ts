import type { ShiftDay } from "@/features/company-shifts";
import { minuteOfDay, MINUTES_PER_DAY, span } from "@/features/company-shifts";

/** Less rest than this between two working days is worth saying. Advice, not a rule. */
export const MINIMUM_REST_HOURS = 11;

export interface Rest {
  day: number;
  next: number;
  minutes: number;
}

/** Minutes of rest from a working day to the next; none across a day off or a fault of hours. */
export function restBetween(
  day: ShiftDay | undefined,
  following: ShiftDay | undefined,
): number | null {
  if (!day || day.kind === "off" || !following || following.kind === "off") return null;
  const last = day.periods.at(-1);
  const ending = last && span(last);
  const first = following.periods[0];
  if (!ending || !first?.start) return null;
  const minutes = MINUTES_PER_DAY + minuteOfDay(first.start) - ending.to;
  return minutes < 0 ? null : minutes;
}

/**
 * The rest after each working day that another follows at once. The days repeat, so the last is
 * followed by the first.
 */
export function restBetweenDays(days: ShiftDay[]): Rest[] {
  return days.flatMap((day, index) => {
    const next = (index + 1) % days.length;
    const minutes = restBetween(day, days[next]);
    return minutes === null ? [] : [{ day: index, next, minutes }];
  });
}

/** The rests under the least, shortest first. */
export const shortRests = (days: ShiftDay[]): Rest[] =>
  restBetweenDays(days)
    .filter((rest) => rest.minutes < MINIMUM_REST_HOURS * 60)
    .sort((a, b) => a.minutes - b.minutes);
