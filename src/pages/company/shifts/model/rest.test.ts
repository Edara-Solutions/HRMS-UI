import { describe, expect, it } from "bun:test";

import type { ShiftDay } from "@/features/company-shifts";

import { MINIMUM_REST_HOURS, restBetweenDays, shortRests } from "./rest";

const off: ShiftDay = { kind: "off" };
const work = (...periods: Array<[string, string]>): ShiftDay => ({
  kind: "onsite",
  periods: periods.map(([start, end]) => ({ start, end })),
});
const week = (days: Record<number, ShiftDay>) =>
  Array.from({ length: 7 }, (_, index) => days[index] ?? off);
const hours = (days: ShiftDay[]) =>
  shortRests(days).map(({ day, next, minutes }) => [day, next, minutes / 60]);

describe("Rest between working days", () => {
  /**
   * @given An evening to midnight before a 09:00 start, and a night ending as a day starts.
   * @when Rest is counted.
   * @then There are 9 hours and none.
   */
  it("counts from the last end to the next start", () => {
    expect(hours(week({ 1: work(["16:00", "00:00"]), 2: work(["09:00", "17:00"]) }))).toEqual([
      [1, 2, 9],
    ]);
    expect(hours(week({ 1: work(["19:00", "07:00"]), 2: work(["07:00", "15:00"]) }))).toEqual([
      [1, 2, 0],
    ]);
  });

  /**
   * @given Nights in a row, 2 days 2 nights 4 off, and exactly the least rest.
   * @when Rest is counted.
   * @then Nothing is short.
   */
  it("finds nothing short where there is enough", () => {
    const night = work(["22:00", "06:00"]);
    const long = work(["19:00", "07:00"]);
    const day = work(["07:00", "19:00"]);

    expect(MINIMUM_REST_HOURS).toBe(11);
    expect(hours([night, night, night, off])).toEqual([]);
    expect(hours([day, day, long, long, off, off, off, off])).toEqual([]);
    expect(hours([work(["14:00", "22:00"]), work(["09:00", "17:00"])])).toEqual([]);
    expect(restBetweenDays([night, night])[0]?.minutes).toBe(16 * 60);
  });

  /**
   * @given A cycle whose last night runs into Day 1, and a Saturday before a Sunday.
   * @when Rest is counted.
   * @then The last day is followed by the first, and one day alone by itself.
   */
  it("follows the last day with the first", () => {
    expect(hours([work(["09:00", "17:00"]), off, work(["22:00", "06:00"])])).toEqual([[2, 0, 3]]);
    expect(hours(week({ 6: work(["16:00", "00:00"]), 0: work(["08:00", "12:00"]) }))).toEqual([
      [6, 0, 8],
    ]);
    expect(hours([work(["06:00", "22:00"])])).toEqual([[0, 0, 8]]);
  });

  /**
   * @given A split day, an overlap, a missing time and several short rests.
   * @when Rest is counted.
   * @then The gap in a day and the overlap are left out, and the shortest comes first.
   */
  it("leaves out what is not rest between days", () => {
    expect(hours([work(["06:00", "10:00"], ["12:00", "16:00"]), off])).toEqual([]);
    expect(hours([work(["20:00", "10:00"]), work(["09:00", "17:00"]), off])).toEqual([]);
    expect(hours([work(["16:00", "00:00"]), work(["", "17:00"]), off])).toEqual([]);
    expect(
      hours([work(["12:00", "23:00"]), work(["09:00", "00:00"]), work(["08:00", "12:00"]), off]),
    ).toEqual([
      [1, 2, 8],
      [0, 1, 10],
    ]);
  });
});
