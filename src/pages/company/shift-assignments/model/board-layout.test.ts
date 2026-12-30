import { describe, expect, it } from "bun:test";

import { period, scheduledPerson, shiftIds } from "../../../../test/shift-assignment-fixtures";
import { boardDays, noScheduleSpans, rowBars, weekStart } from "./board-layout";

const week = (hours: { start: string; end: string }) => {
  const worked = { kind: "onsite" as const, periods: [hours] };
  const off = { kind: "off" as const };
  return [worked, worked, worked, worked, worked, off, off];
};
const shift = (publicId: string, patch = {}) => ({
  publicId,
  repeats: "week" as const,
  days: week({ start: "09:00", end: "17:00" }),
  nextChangeOn: null,
  ...patch,
});
const office = shift(shiftIds.office);
const night = shift(shiftIds.night, { days: week({ start: "22:00", end: "06:00" }) });
/** Two weeks from Sunday 27 December 2026. */
const start = "2026-12-27";

describe("The days of the board", () => {
  /**
   * @given A Wednesday.
   * @when The board's first day is found.
   * @then It is the Sunday before, and the days run on from there across a year's end.
   */
  it("starts weeks on Sunday", () => {
    expect(weekStart("2026-12-30")).toBe(start);
    expect(weekStart(start)).toBe(start);
    expect(boardDays(start, 2)).toHaveLength(14);
    expect(boardDays(start, 2).at(-1)).toBe("2027-01-09");
  });
});

describe("The bars of a person", () => {
  /**
   * @given A period of a Shift that is deleted or cannot be read.
   * @when The row is laid out.
   * @then It is not taken for a day Shift.
   */
  it("does not guess the pattern of an unknown Shift", () => {
    const person = scheduledPerson({ periods: [period("office", start)] });

    expect(rowBars(person, start, 14, [])[0]?.pattern).toBe("unknown");
  });

  /**
   * @given Office until Tuesday, a night Shift from Thursday, nothing between.
   * @when The row is laid out.
   * @then Each is one bar at its place with its pattern, and the gap is said to be no schedule.
   */
  it("draws one bar for each assignment and the gap between", () => {
    const person = scheduledPerson({
      periods: [period("office", start, "2026-12-29"), period("night", "2026-12-31", null)],
    });

    const bars = rowBars(person, start, 14, [office, night]);

    expect(bars.map(({ offset, length, pattern }) => [offset, length, pattern])).toEqual([
      [0, 3, "day"],
      [4, 10, "night"],
    ]);
    expect(noScheduleSpans(person, bars, start, 14)).toEqual([{ offset: 3, length: 1 }]);
  });

  /**
   * @given A weekly Shift with Friday and Saturday off, whose hours change on 8 January.
   * @when The row is laid out.
   * @then The days off are marked up to the change and not from it on.
   */
  it("marks free days only while the hours are known", () => {
    const person = scheduledPerson({ periods: [period("office", start, null)] });

    const [bar] = rowBars(person, start, 14, [{ ...office, nextChangeOn: "2027-01-08" }]);

    expect(bar?.free).toEqual([5, 6]);
  });

  /**
   * @given A Rotation of two days on and two off, its cycle begun a day before the board.
   * @when The row is laid out.
   * @then The free days follow the cycle.
   */
  it("follows a Rotation's cycle", () => {
    const on = { kind: "onsite" as const, periods: [{ start: "07:00", end: "19:00" }] };
    const off = { kind: "off" as const };
    const rotation = shift(shiftIds.early, {
      repeats: "rotation" as const,
      days: [on, on, off, off],
    });
    const planned = period("early", start, null);
    const person = scheduledPerson({
      periods: [planned],
      assignments: [
        {
          publicId: planned.assignmentPublicId ?? "",
          shiftPublicId: shiftIds.early,
          shiftName: "Early",
          shiftNameLanguage: "en",
          shiftSecondName: null,
          startsOn: start,
          endsOn: null,
          cycleStartsOn: "2026-12-26",
          state: "SCHEDULED",
          cancelledAt: null,
        },
      ],
    });

    const [bar] = rowBars(person, start, 7, [rotation]);

    expect(bar?.pattern).toBe("rotation");
    expect(bar?.free).toEqual([1, 2, 5, 6]);
  });
});
