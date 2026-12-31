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
  /** Who is chosen here instead of the source's coverage. */
  coverage?: { wholeCompany: boolean; branches: readonly string[] };
}

/** The Branches that are still there; unknown where they may not be viewed. */
export type ActiveBranches = ReadonlySet<string> | undefined;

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

const isThere = (publicId: string, active: ActiveBranches) => active?.has(publicId) ?? true;

/** The source's Branches that have been deleted, which a copy leaves out. */
export const goneBranches = (holiday: Holiday, active?: ActiveBranches) =>
  holiday.branches.filter((branch) => branch.deleted || !isThere(branch.publicId, active));

export function coverageOf({ source, coverage }: CopyEntry, active?: ActiveBranches) {
  const chosen = coverage ?? {
    wholeCompany: source.wholeCompany,
    branches: liveBranches(source).map((branch) => branch.publicId),
  };
  return {
    wholeCompany: chosen.wholeCompany,
    // Kept while the whole Company is chosen, for going back to them.
    branches: chosen.branches.filter((id) => isThere(id, active)),
  };
}

/** The Branches an entry is for, among those it had and those listed. */
export function branchesOf(
  entry: CopyEntry,
  listed: readonly Omit<Holiday["branches"][number], "deleted">[],
  active?: ActiveBranches,
): Holiday["branches"] {
  const { wholeCompany, branches } = coverageOf(entry, active);
  if (wholeCompany) return [];
  const held = entry.source.branches;
  return held
    .concat(
      listed
        .filter((branch) => !held.some((had) => had.publicId === branch.publicId))
        .map(({ publicId, name, nameLanguage, secondName }) => ({
          publicId,
          name,
          nameLanguage,
          secondName,
          deleted: false,
        })),
    )
    .filter((branch) => branches.includes(branch.publicId));
}

export function bodyOfEntry(entry: CopyEntry, active?: ActiveBranches): HolidayBody {
  const { source, startsOn, endsOn } = entry;
  const { wholeCompany, branches } = coverageOf(entry, active);
  return {
    name: source.name,
    secondName: source.secondName,
    startsOn,
    endsOn,
    wholeCompany,
    ...(wholeCompany ? {} : { branchPublicIds: branches }),
  };
}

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

export type EntryState = "open" | "have" | "past" | "nobody";

export function entryState(
  entry: CopyEntry,
  there: ReadonlySet<string>,
  today: string,
  active?: ActiveBranches,
): EntryState {
  if (there.has(entry.id)) return "have";
  const { wholeCompany, branches } = coverageOf(entry, active);
  if (!wholeCompany && branches.length === 0) return "nobody";
  return entry.startsOn < today ? "past" : "open";
}

/** The entry a day earlier or later, or null where that leaves the year or goes before today. */
export function stepped(entry: CopyEntry, days: -1 | 1, today: string): CopyEntry | null {
  const startsOn = addDays(entry.startsOn, days);
  if (startsOn.slice(0, 4) !== entry.startsOn.slice(0, 4)) return null;
  if (days < 0 && startsOn < today) return null;
  return { ...startingOn(entry, startsOn), islamic: false };
}
