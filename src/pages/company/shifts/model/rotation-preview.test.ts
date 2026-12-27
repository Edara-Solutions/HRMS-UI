import { describe, expect, it } from "bun:test";

import { previewDays } from "./rotation-preview";

const dates = (first: string, count: number) =>
  previewDays(first, 4)
    .slice(0, count)
    .map((entry) => entry.date);

describe("Rotation preview", () => {
  /**
   * @given A first day near the end of a month, a year and a leap February.
   * @when The dates are listed.
   * @then They follow the calendar, whole days at a time.
   */
  it("follows the calendar over month ends and leap days", () => {
    expect(dates("2026-12-30", 3)).toEqual(["2026-12-30", "2026-12-31", "2027-01-01"]);
    expect(dates("2028-02-28", 3)).toEqual(["2028-02-28", "2028-02-29", "2028-03-01"]);
    expect(dates("2027-02-28", 2)).toEqual(["2027-02-28", "2027-03-01"]);
  });

  /**
   * @given Cycles of one day and of 56.
   * @when Two weeks are listed.
   * @then The place in the cycle starts at the first day and goes round.
   * @reviewed a1ff321b1698ddeceb621c95
   */
  it("goes round the cycle from its first day", () => {
    const one = previewDays("2027-01-01", 1);
    const long = previewDays("2027-01-01", 56);
    const six = previewDays("2027-01-01", 6);

    expect(one).toHaveLength(14);
    expect(new Set(one.map((entry) => entry.day))).toEqual(new Set([0]));
    expect(long.map((entry) => entry.day)).toEqual(Array.from({ length: 14 }, (_, index) => index));
    expect(six.slice(5, 8).map((entry) => entry.day)).toEqual([5, 0, 1]);
  });

  /**
   * @given A first day on each weekday, over dates when clocks change in many places.
   * @when Two weeks are listed.
   * @then Fourteen different dates run from it to the thirteenth day after.
   */
  it("starts on any weekday without missing a date", () => {
    const spans = [
      ["2027-03-22", "2027-04-04"],
      ["2027-03-23", "2027-04-05"],
      ["2027-03-24", "2027-04-06"],
      ["2027-03-25", "2027-04-07"],
      ["2027-03-26", "2027-04-08"],
      ["2027-03-27", "2027-04-09"],
      ["2027-03-28", "2027-04-10"],
    ] as const;
    for (const [first, last] of spans) {
      const listed = previewDays(first, 3).map((entry) => entry.date);

      expect(listed[0]).toBe(first);
      expect(listed.at(-1)).toBe(last);
      expect(listed).toEqual([...new Set(listed)].sort());
      expect(listed).toHaveLength(14);
    }
  });
});
