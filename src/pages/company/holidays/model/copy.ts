import type { Holiday, HolidayBody } from "../api/holidays";
import { addDays, daysBetween } from "./calendar";

export const BULK_LIMIT = 100;

export interface CopyEntry {
  /** The public id of the holiday copied. */
  id: string;
  source: Holiday;
  startsOn: string;
  endsOn: string;
  ticked: boolean;
  /** Set to the Islamic date, which is an estimate until announced. */
  islamic: boolean;
}

/** The same day and month in another year; 29 February becomes 28 February where there is none. */
export function sameDay(date: string, year: number) {
  const moved = `${year}${date.slice(4)}`;
  const leap = new Date(Date.UTC(year, 1, 29)).getUTCMonth() === 1;
  return date.endsWith("-02-29") && !leap ? `${year}-02-28` : moved;
}

/** An entry put on a first day, keeping the source's length. */
export const startingOn = (entry: CopyEntry, startsOn: string) => ({
  ...entry,
  startsOn,
  endsOn: addDays(startsOn, daysBetween(entry.startsOn, entry.endsOn)),
});

export function draftEntries(previous: readonly Holiday[], year: number): CopyEntry[] {
  return previous
    .filter((holiday) => !holiday.cancelled && holiday.startsOn.startsWith(`${year - 1}-`))
    .sort((a, b) => a.startsOn.localeCompare(b.startsOn))
    .map((source) => {
      const startsOn = sameDay(source.startsOn, year);
      return {
        id: source.publicId,
        source,
        startsOn,
        endsOn: addDays(startsOn, daysBetween(source.startsOn, source.endsOn)),
        ticked: true,
        islamic: false,
      };
    });
}

export const liveBranches = (holiday: Holiday) =>
  holiday.branches.filter((branch) => !branch.deleted);

export const bodyOfEntry = ({ source, startsOn, endsOn }: CopyEntry): HolidayBody => ({
  name: source.name,
  secondName: source.secondName,
  startsOn,
  endsOn,
  wholeCompany: source.wholeCompany,
  ...(source.wholeCompany
    ? {}
    : { branchPublicIds: liveBranches(source).map((branch) => branch.publicId) }),
});

const identity = (holiday: Holiday) =>
  JSON.stringify([
    holiday.name,
    holiday.secondName,
    holiday.wholeCompany,
    liveBranches(holiday)
      .map((branch) => branch.publicId)
      .sort(),
  ]);

/**
 * The entries the new year already holds, by names and coverage, as their dates may have been
 * moved since. Each stored holiday stands for one entry, the nearest in date.
 */
export function alreadyThere(entries: readonly CopyEntry[], stored: readonly Holiday[]) {
  const found = new Set<string>();
  for (const holiday of stored) {
    const [nearest] = entries
      .filter((entry) => !found.has(entry.id) && identity(entry.source) === identity(holiday))
      .sort(
        (a, b) =>
          Math.abs(daysBetween(a.startsOn, holiday.startsOn)) -
          Math.abs(daysBetween(b.startsOn, holiday.startsOn)),
      );
    if (nearest) found.add(nearest.id);
  }
  return found;
}

export type EntryState = "open" | "have" | "past" | "deleted";

export function entryState(
  entry: CopyEntry,
  there: ReadonlySet<string>,
  today: string,
): EntryState {
  if (there.has(entry.id)) return "have";
  if (!entry.source.wholeCompany && liveBranches(entry.source).length === 0) return "deleted";
  return entry.startsOn < today ? "past" : "open";
}

/** The entry a day earlier or later, or null where that leaves the year or goes before today. */
export function stepped(entry: CopyEntry, days: -1 | 1, today: string): CopyEntry | null {
  const startsOn = addDays(entry.startsOn, days);
  if (startsOn.slice(0, 4) !== entry.startsOn.slice(0, 4)) return null;
  if (days < 0 && startsOn < today) return null;
  return { ...startingOn(entry, startsOn), islamic: false };
}
