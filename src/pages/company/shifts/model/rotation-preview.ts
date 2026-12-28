import { addDays } from "@/shared/lib/date-edge";

const PREVIEW_DAYS = 14;

/**
 * The two weeks of calendar dates from `first` with the day of the cycle each falls on, counting
 * from zero.
 */
export function previewDays(first: string, cycle: number) {
  return Array.from({ length: PREVIEW_DAYS }, (_, index) => ({
    date: addDays(first, index),
    day: index % cycle,
  }));
}
