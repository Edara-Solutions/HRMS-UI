import type { companyOrganizationOperations, OperationResult } from "@/shared/api";

type HoursList = OperationResult<typeof companyOrganizationOperations.shiftHours>;
type HoursSet = HoursList["items"][number];
type ShiftDay = HoursSet["days"][number];

/** Hours over time for tests: sets and the periods in which they apply, as the server says them. */
export const off: ShiftDay = { kind: "off" };
export const work = (start: string, end: string): ShiftDay => ({
  kind: "onsite",
  periods: [{ start, end }],
});
/** Sunday to Thursday on the given day, Friday and Saturday off. */
export const officeWeek = (day: ShiftDay): ShiftDay[] => [day, day, day, day, day, off, off];

/** A stored set of hours; `digit` tells its public id apart. */
export function storedHours(digit: number, patch: Partial<HoursSet> = {}): HoursSet {
  return {
    publicId: `b0d67fb0-9562-4d94-a6d4-dce8e3ac17b${digit}`,
    startsOn: "2026-12-01",
    endsOn: null,
    state: "ACTIVE",
    days: officeWeek(work("09:00", "17:00")),
    worksOnHolidays: false,
    cancelledAt: null,
    insteadPublicId: null,
    ...patch,
  };
}

/** A list from sets and `[startsOn, endsOn, set]` rows. */
export function hoursList(
  items: HoursSet[],
  periods: Array<[string, string | null, HoursSet]>,
): HoursList {
  return {
    items,
    periods: periods.map(([startsOn, endsOn, set]) => ({
      startsOn,
      endsOn,
      hoursPublicId: set.publicId,
    })),
  };
}

export const usual = storedHours(1);
export const ramadan = storedHours(2, {
  startsOn: "2027-02-08",
  endsOn: "2027-03-09",
  state: "SCHEDULED",
  days: officeWeek(work("10:00", "15:00")),
  insteadPublicId: usual.publicId,
});
export const withRamadan = hoursList(
  [usual, ramadan],
  [
    ["2026-12-01", "2027-02-07", usual],
    ["2027-02-08", "2027-03-09", ramadan],
    ["2027-03-10", null, usual],
  ],
);
