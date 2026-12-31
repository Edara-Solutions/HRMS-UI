export interface DateRange {
  startsOn: string;
  endsOn: string;
}

type Dated = DateRange & { wholeCompany: boolean };

const DAY = 86_400_000;
const time = (date: string) => Date.parse(`${date}T00:00:00Z`);

export const addDays = (date: string, days: number) =>
  new Date(time(date) + days * DAY).toISOString().slice(0, 10);

/** How far the second date is from the first. */
export const daysBetween = (from: string, to: string) => Math.round((time(to) - time(from)) / DAY);

/** Both ends counted. */
export const dayCount = (startsOn: string, endsOn: string) => daysBetween(startsOn, endsOn) + 1;

/** A month's dates, and the empty cells before the first in a week that starts on Sunday. */
export function monthDays(year: number, month: number) {
  const first = new Date(Date.UTC(year, month, 1));
  const length = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const start = first.toISOString().slice(0, 10);
  return {
    blanks: first.getUTCDay(),
    days: Array.from({ length }, (_, day) => addDays(start, day)),
  };
}

export const holidaysOn = <T extends Dated>(holidays: readonly T[], date: string): T[] =>
  holidays
    .filter((holiday) => holiday.startsOn <= date && date <= holiday.endsOn)
    .sort((a, b) => Number(b.wholeCompany) - Number(a.wholeCompany));

export const comingHolidays = <T extends DateRange>(holidays: readonly T[], today: string): T[] =>
  holidays
    .filter((holiday) => holiday.endsOn >= today)
    .sort((a, b) => a.startsOn.localeCompare(b.startsOn));

const later = (a: string, b: string) => (a > b ? a : b);

/** The days of a new Holiday picked from one day to another. */
export function pickedRange(from: string, to: string, today: string): DateRange {
  const [first, last] = from <= to ? [from, to] : [to, from];
  return { startsOn: later(first, today), endsOn: later(last, today) };
}

/** Where a Holiday lands when the day held is dragged to another. */
export function movedRange(range: DateRange, held: string, over: string, today: string): DateRange {
  const startsOn = later(addDays(range.startsOn, daysBetween(held, over)), today);
  return { startsOn, endsOn: addDays(startsOn, daysBetween(range.startsOn, range.endsOn)) };
}

/** The part of a range within a month (`YYYY-MM`), as text so that a month redraws only for it. */
export function paintedDays(range: DateRange | null, month: string): string | undefined {
  if (!range?.startsOn || !range.endsOn) return undefined;
  const from = later(range.startsOn, `${month}-01`);
  const to = range.endsOn < `${month}-31` ? range.endsOn : `${month}-31`;
  return from <= to ? `${from}..${to}` : undefined;
}
