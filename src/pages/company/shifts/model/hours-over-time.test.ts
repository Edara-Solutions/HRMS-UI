import { describe, expect, it } from "bun:test";

import { addDays, daysBetween, weekdayOf } from "@/shared/lib/date-edge";

import {
  hoursList,
  ramadan,
  storedHours,
  usual,
  withRamadan,
} from "../../../../test/shift-hours-fixtures";
import { listedOn, pastSets, periodsFrom, periodShares } from "./hours-over-time";

describe("Hours over time", () => {
  /**
   * @given Usual hours with a temporary change over them.
   * @when The hours of dates before, inside and after it are asked.
   * @then The server's periods say which apply.
   */
  it("reads which hours apply on a date from the periods", () => {
    expect(listedOn(withRamadan, "2027-02-07")).toBe(usual);
    expect(listedOn(withRamadan, "2027-02-08")).toBe(ramadan);
    expect(listedOn(withRamadan, "2027-03-10")).toBe(usual);
    // The first hours cover every earlier date too.
    expect(listedOn(withRamadan, "2020-01-01")).toBe(usual);
  });

  /**
   * @given Periods of which one is over.
   * @when The periods from today are listed.
   * @then The past one is left out and each keeps its hours.
   */
  it("lists the periods from today on", () => {
    const first = storedHours(3, { endsOn: null, state: "ENDED" });
    const list = hoursList(
      [first, usual],
      [
        ["2026-01-01", "2026-11-30", first],
        ["2026-12-01", null, usual],
      ],
    );

    expect(periodsFrom(list, "2026-12-27")).toEqual([
      { startsOn: "2026-12-01", endsOn: null, hours: usual },
    ]);
    expect(pastSets(list)).toEqual([first]);
  });

  /**
   * @given Three periods from today.
   * @when Their widths are worked out.
   * @then Each is as wide as its days, the last open one taking a fair share.
   */
  it("draws the periods to scale from today", () => {
    const shares = periodShares(periodsFrom(withRamadan, "2026-12-27"), "2026-12-27");

    expect(shares).toEqual([43, 30, 37]);
  });
});

describe("Calendar dates", () => {
  /**
   * @given Dates at the end of a month, a year and a leap February.
   * @when Days are added and counted.
   * @then Whole calendar days come out.
   */
  it("adds and counts whole days", () => {
    expect(addDays("2027-01-31", 1)).toBe("2027-02-01");
    expect(addDays("2028-02-28", 1)).toBe("2028-02-29");
    expect(addDays("2027-01-01", -1)).toBe("2026-12-31");
    expect(daysBetween("2027-03-01", "2027-04-01")).toBe(31);
  });

  /**
   * @given A Sunday and a Saturday.
   * @when Their weekday is asked.
   * @then Sunday is 0 and Saturday 6.
   */
  it("counts weekdays from Sunday", () => {
    expect(weekdayOf("2026-12-27")).toBe(0);
    expect(weekdayOf("2027-01-02")).toBe(6);
  });
});
