const MILLISECONDS_PER_DAY = 86_400_000;
const PREVIEW_DAYS = 14;

/**
 * The two weeks of calendar dates from `first` ("YYYY-MM-DD") with the day of the cycle each falls on,
 * counting from zero. Whole days only: the arithmetic is in UTC, where every day is as long.
 */
export function previewDays(first: string, cycle: number) {
  const start = Date.parse(`${first}T00:00:00Z`);
  return Array.from({ length: PREVIEW_DAYS }, (_, index) => ({
    date: new Date(start + index * MILLISECONDS_PER_DAY).toISOString().slice(0, 10),
    day: index % cycle,
  }));
}
