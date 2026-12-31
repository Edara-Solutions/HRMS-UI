import { describe, expect, it } from "bun:test";

import { islamicDates } from "./islamic";

describe("the Islamic date in another year", () => {
  /**
   * @given Feasts of 2027 by their Gregorian dates.
   * @when The same Islamic day and month are looked for in 2028 and 2026.
   * @then The known Umm al-Qura dates come back.
   */
  it("finds the same Islamic day and month", () => {
    expect(islamicDates("2027-03-09", 2028)).toEqual(["2028-02-26"]);
    expect(islamicDates("2027-03-09", 2026)).toEqual(["2026-03-20"]);
    expect(islamicDates("2027-05-16", 2028)).toEqual(["2028-05-05"]);
  });

  /**
   * @given The first of Ramadan.
   * @when 2030, whose ends both fall in Ramadan's start, is searched.
   * @then Both dates come back in order.
   */
  it("gives both dates of a year that has the day twice", () => {
    expect(islamicDates("2028-01-28", 2030)).toEqual(["2030-01-05", "2030-12-26"]);
  });

  /**
   * @given The thirtieth of Ramadan.
   * @when A year whose Ramadan has twenty-nine days is searched.
   * @then No date comes back.
   */
  it("gives nothing where the year has no such day", () => {
    expect(islamicDates("2030-02-03", 2028)).toEqual([]);
  });
});
