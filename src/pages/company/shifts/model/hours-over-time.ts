import type { companyOrganizationOperations, OperationResult } from "@/shared/api";
import { addDays, daysBetween } from "@/shared/lib/date-edge";

export type HoursList = OperationResult<typeof companyOrganizationOperations.shiftHours>;
export type HoursSet = HoursList["items"][number];
/** A period of a previewed change; the set the change would add has no id yet. */
export type PreviewPeriod = OperationResult<
  typeof companyOrganizationOperations.previewShiftHours
>["periods"][number];

/** Which hours apply from which day, in a line of periods without gaps. */
export interface Span<Hours> {
  startsOn: string;
  /** Null for the last period, which does not end. */
  endsOn: string | null;
  hours: Hours;
}

/** The hours of a date in a line; the first period covers every earlier date too. */
export function spanOn<Hours>(line: Span<Hours>[], date: string): Hours {
  const found = line.filter((span) => span.startsOn <= date).at(-1) ?? line[0];
  if (!found) {
    throw new Error("A Shift has no hours");
  }
  return found.hours;
}

const setOf = ({ items }: HoursList, publicId: string) => {
  const found = items.find((set) => set.publicId === publicId);
  if (!found) {
    throw new Error("A period names hours that are not listed");
  }
  return found;
};

/** The server's periods, each with its set. */
export const listedPeriods = (list: HoursList): Span<HoursSet>[] =>
  list.periods.map(({ startsOn, endsOn, hoursPublicId }) => ({
    startsOn,
    endsOn,
    hours: setOf(list, hoursPublicId),
  }));

/** The set the server's periods give a date. */
export const listedOn = (list: HoursList, date: string) => spanOn(listedPeriods(list), date);

export const periodsFrom = (list: HoursList, today: string) =>
  listedPeriods(list).filter(({ endsOn }) => endsOn === null || endsOn >= today);

/** The sets that are over, or were cancelled. */
export const pastSets = ({ items }: HoursList) =>
  items.filter(({ state }) => state === "ENDED" || state === "CANCELLED");

const OPEN_SHARE = 30;

/** How wide to draw each period: its days from today, the open one a share like the others. */
export function periodShares(periods: Span<HoursSet>[], today: string): number[] {
  const lengths = periods.map(({ startsOn, endsOn }) =>
    endsOn === null ? null : daysBetween(startsOn > today ? startsOn : today, addDays(endsOn, 1)),
  );
  const closed = lengths.filter((length) => length !== null);
  const average = closed.reduce((sum, length) => sum + length, 0) / (closed.length || 1);
  return lengths.map((length) => length ?? Math.max(OPEN_SHARE, Math.round(average)));
}
