import { describe, expect, it } from "bun:test";

import {
  officeWeek,
  ramadan,
  storedHours,
  usual,
  withRamadan,
  work,
} from "../../../../test/shift-hours-fixtures";
import {
  differences,
  firstClash,
  hoursOn,
  lineOfSets,
  newShortRests,
  previewLine,
} from "./hours-effect";
import { listedPeriods } from "./hours-over-time";

const today = "2026-12-27";
const night = officeWeek(work("22:00", "06:00"));
const early = officeWeek(work("05:00", "13:00"));
const added = { days: officeWeek(work("10:00", "15:00")), worksOnHolidays: false };

describe("What a change of hours does", () => {
  /**
   * @given A planned temporary change and a preview that keeps its hours ten days longer.
   * @when The two lines are compared.
   * @then Only the added days differ.
   */
  it("gives only the dates where the hours differ", () => {
    const after = previewLine(
      withRamadan,
      [
        { startsOn: "2026-12-01", endsOn: "2027-02-07", hoursPublicId: usual.publicId },
        { startsOn: "2027-02-08", endsOn: "2027-03-19", hoursPublicId: null },
        { startsOn: "2027-03-20", endsOn: null, hoursPublicId: usual.publicId },
      ],
      added,
    );

    const found = differences(listedPeriods(withRamadan), after ?? [], today, "week");

    expect(found.map(({ startsOn, endsOn }) => [startsOn, endsOn])).toEqual([
      ["2027-03-10", "2027-03-19"],
    ]);
  });

  /**
   * @given A temporary set of the same first day as a lasting one, and a cancelled set.
   * @when The hours of dates are asked.
   * @then The temporary one wins while it lasts, cancelled ones never count and the first
   * lasting set covers earlier dates.
   */
  it("follows the rule of which set applies", () => {
    const lasting = storedHours(1, { startsOn: "2027-01-01" });
    const temporary = storedHours(2, { startsOn: "2027-01-01", endsOn: "2027-01-05" });
    const dropped = storedHours(3, { startsOn: "2027-01-02", cancelledAt: "2026-12-01" });
    const sets = [temporary, dropped, lasting];

    expect(hoursOn(sets, "2027-01-03")).toBe(temporary);
    expect(hoursOn(sets, "2027-01-06")).toBe(lasting);
    expect(hoursOn(sets, "2020-01-01")).toBe(lasting);
    expect(lineOfSets(sets, today).map((period) => period.startsOn)).toEqual([
      today,
      "2027-01-01",
      "2027-01-06",
    ]);
  });

  /**
   * @given Nights giving way to an early start, at the start and at the end of a change.
   * @when The first clash is looked for.
   * @then The two days and their times are named.
   */
  it("finds the first night running into the next day", () => {
    const nights = [storedHours(1, { days: night })];
    const mornings = [storedHours(1, { days: early })];
    const change = { startsOn: "2027-01-04", worksOnHolidays: false };

    expect(firstClash(nights, { ...change, days: early }, today)).toEqual({
      eve: "2027-01-03",
      date: "2027-01-04",
      end: "06:00",
      start: "05:00",
      typed: "start",
    });
    expect(
      firstClash(mornings, { ...change, days: night, endsOn: "2027-01-06" }, today),
    ).toMatchObject({ eve: "2027-01-06", date: "2027-01-07", typed: "night" });
    expect(firstClash([usual, ramadan], { ...change, days: usual.days }, today)).toBeUndefined();
  });

  /**
   * @given Nights giving way to a 09:00 start.
   * @when Short rest is looked for, with and without the change.
   * @then It is told only where the change makes those days meet.
   */
  it("tells short rest only where the change creates it", () => {
    const nights = { days: night, worksOnHolidays: false };
    const day = { days: usual.days, worksOnHolidays: false };
    const before = [{ startsOn: "2026-12-01", endsOn: null, hours: nights }];
    const after = [
      { startsOn: "2026-12-01", endsOn: "2027-01-03", hours: nights },
      { startsOn: "2027-01-04", endsOn: null, hours: day },
    ];

    expect(newShortRests(before, after, today)).toEqual([
      { eve: "2027-01-03", date: "2027-01-04", rest: 180 },
    ]);
    expect(newShortRests(after, after, today)).toEqual([]);
  });

  /**
   * @given A temporary set of the first day of a lasting change.
   * @when The first clash of the change is looked for.
   * @then The set the change replaces is not part of it.
   */
  it("leaves the replaced sets out of a clash", () => {
    const sets = [
      storedHours(1, { days: night }),
      storedHours(2, { startsOn: "2027-01-04", endsOn: "2027-01-08", days: early }),
    ];
    const change = { startsOn: "2027-01-04", days: usual.days, worksOnHolidays: false };

    expect(firstClash(sets, change, today)).toBeUndefined();
  });

  /**
   * @given Lines that differ alike over two periods in a row, then differently.
   * @when They are compared.
   * @then The alike ones are one stretch and the different one is its own.
   */
  it("joins stretches only when they change alike", () => {
    const hours = (days: typeof night) => ({ days, worksOnHolidays: false });
    const before = [{ startsOn: "2026-12-01", endsOn: null, hours: hours(usual.days) }];
    const after = [
      { startsOn: "2026-12-01", endsOn: "2027-01-31", hours: hours(early) },
      { startsOn: "2027-02-01", endsOn: "2027-02-28", hours: hours(early) },
      { startsOn: "2027-03-01", endsOn: null, hours: hours(night) },
    ];

    expect(
      differences(before, after, today, "week").map(({ startsOn, endsOn }) => [startsOn, endsOn]),
    ).toEqual([
      [today, "2027-02-28"],
      ["2027-03-01", null],
    ]);
  });

  /**
   * @given Two periods in a row with different hours that the same new hours replace.
   * @when They are compared.
   * @then Each is its own stretch, as each had other hours before.
   */
  it("keeps apart stretches that had different hours before", () => {
    const hours = (days: typeof night) => ({ days, worksOnHolidays: false });
    const before = [
      { startsOn: "2026-12-01", endsOn: "2027-01-31", hours: hours(usual.days) },
      { startsOn: "2027-02-01", endsOn: null, hours: hours(early) },
    ];
    const after = [{ startsOn: "2026-12-01", endsOn: null, hours: hours(night) }];

    expect(differences(before, after, today, "week").map(({ startsOn }) => startsOn)).toEqual([
      today,
      "2027-02-01",
    ]);
  });
});
