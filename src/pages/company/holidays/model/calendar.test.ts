import { describe, expect, it } from "bun:test";

import {
  addDays,
  comingHolidays,
  dayCount,
  holidaysOn,
  monthDays,
  movedRange,
  paintedDays,
  pickedRange,
} from "./calendar";

const holiday = (publicId: string, startsOn: string, endsOn: string, wholeCompany = true) => ({
  publicId,
  startsOn,
  endsOn,
  wholeCompany,
});
const eid = holiday("eid", "2027-05-16", "2027-05-19");

describe("Holiday calendar dates", () => {
  /**
   * @given Dates around the ends of months, years and a leap February.
   * @when Days are added or counted.
   * @then They follow the calendar, counting both ends.
   */
  it("adds and counts whole days", () => {
    expect(addDays("2027-12-31", 1)).toBe("2028-01-01");
    expect(addDays("2028-03-01", -1)).toBe("2028-02-29");
    expect(dayCount("2027-05-16", "2027-05-19")).toBe(4);
    expect(dayCount("2027-05-16", "2027-05-16")).toBe(1);
  });

  /**
   * @given May 2027, which starts on a Saturday.
   * @when Its grid is laid out.
   * @then Weeks start on Sunday, so six blanks come first.
   */
  it("lays a month out in weeks from Sunday", () => {
    const month = monthDays(2027, 4);

    expect(month.blanks).toBe(6);
    expect(month.days).toHaveLength(31);
    expect(month.days[0]).toBe("2027-05-01");
    expect(month.days.at(-1)).toBe("2027-05-31");
  });

  /**
   * @given A Holiday of several days and a Branch Holiday inside it.
   * @when A day is looked up.
   * @then Each Holiday on it is found, the whole Company's first.
   */
  it("finds the Holidays on a day, the whole Company's first", () => {
    const branch = holiday("branch", "2027-05-17", "2027-05-17", false);

    expect(holidaysOn([branch, eid], "2027-05-17").map((h) => h.publicId)).toEqual([
      "eid",
      "branch",
    ]);
    expect(holidaysOn([branch, eid], "2027-05-20")).toEqual([]);
  });

  /**
   * @given Past, running and later Holidays.
   * @when The coming ones are listed.
   * @then Those not yet over come in date order.
   */
  it("lists what is not over yet, soonest first", () => {
    const list = [
      holiday("late", "2027-07-23", "2027-07-23"),
      holiday("past", "2027-01-07", "2027-01-07"),
      holiday("running", "2027-04-19", "2027-04-21"),
    ];

    expect(comingHolidays(list, "2027-04-20").map((h) => h.publicId)).toEqual(["running", "late"]);
  });

  /**
   * @given Two days picked in either order, from or before today.
   * @when A new Holiday's days are read from them.
   * @then They are in order and never start before today.
   */
  it("reads a picked range in order, from today on", () => {
    expect(pickedRange("2027-09-09", "2027-09-06", "2027-04-20")).toEqual({
      startsOn: "2027-09-06",
      endsOn: "2027-09-09",
    });
    expect(pickedRange("2027-04-22", "2027-04-01", "2027-04-20")).toEqual({
      startsOn: "2027-04-20",
      endsOn: "2027-04-22",
    });
  });

  /**
   * @given A Holiday dragged by a day forward and far into the past.
   * @when Its new days are read.
   * @then It keeps its length and stops at today.
   */
  it("moves a Holiday without changing its length or going before today", () => {
    expect(movedRange(eid, "2027-05-17", "2027-05-18", "2027-04-20")).toEqual({
      startsOn: "2027-05-17",
      endsOn: "2027-05-20",
    });
    expect(movedRange(eid, "2027-05-16", "2027-01-01", "2027-04-20")).toEqual({
      startsOn: "2027-04-20",
      endsOn: "2027-04-23",
    });
  });

  /**
   * @given A range that crosses a month.
   * @when The days to paint are listed for a month.
   * @then Only that month's days of the range are given.
   */
  it("names the days of a range that fall in a month", () => {
    const range = { startsOn: "2027-05-30", endsOn: "2027-06-02" };

    expect(paintedDays(range, "2027-06")).toEqual("2027-06-01..2027-06-02");
    expect(paintedDays(range, "2027-07")).toBeUndefined();
  });
});
