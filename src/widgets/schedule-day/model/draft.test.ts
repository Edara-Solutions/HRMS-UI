import { describe, expect, it } from "bun:test";

import { scheduleDays } from "../../../test/schedule-fixtures";
import { drawnDay } from "./draft";

describe("The day as entered", () => {
  /**
   * @given A night from 22:00 to 02:00 and a second period from 03:00 to 06:00.
   * @when The entries are drawn.
   * @then The second period starts and ends on the next day.
   */
  it("puts both ends of a period after midnight on the next day", () => {
    const [day] = scheduleDays("2027-04-29", "2027-04-29");
    if (!day) throw new Error("no day");
    const drawn = drawnDay(day, {
      dayKind: "onsite",
      periods: [
        { start: "22:00", end: "02:00" },
        { start: "03:00", end: "06:00" },
      ],
    });
    expect(
      drawn.periods.map(({ startsNextDay, endsNextDay }) => [startsNextDay, endsNextDay]),
    ).toEqual([
      [false, true],
      [true, true],
    ]);
  });
});
