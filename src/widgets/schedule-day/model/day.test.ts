import { describe, expect, it } from "bun:test";

import { period, scheduleDay, scheduleDays } from "../../../test/schedule-fixtures";
import {
  bands,
  blockFits,
  comingUp,
  daysBetween,
  firstHoliday,
  hoursFit,
  minuteNow,
  minutesLeft,
  scaleOf,
  scheduleDate,
  splitFits,
  toneOf,
  weekOf,
} from "./day";

const holiday = { name: "Labour Day", nameLanguage: "en" as const, secondName: null };

const computer = { desk: true, wide: true, twelve: false };
const phone = { desk: false, wide: false, twelve: false };

describe("schedule days", () => {
  /**
   * @given Days of every kind.
   * @when Each is read for how to show it.
   * @then A Holiday reads as a day off unless it is worked, and remote differs from on site.
   */
  it("tells what kind of day to show", () => {
    expect(toneOf(scheduleDay("2027-04-27"))).toBe("onsite");
    expect(toneOf(scheduleDay("2027-04-27", { place: "remote" }))).toBe("remote");
    expect(toneOf(scheduleDay("2027-04-27", { holidays: [holiday] }))).toBe("onsite");
    expect(toneOf(scheduleDay("2027-04-27", { kind: "holiday" }))).toBe("off");
    expect(toneOf(scheduleDay("2027-04-27", { kind: "day-off" }))).toBe("off");
    expect(toneOf(scheduleDay("2027-04-27", { kind: "no-schedule" }))).toBe("none");
    expect(toneOf(scheduleDay("2027-04-27", { kind: "outside-employment" }))).toBe("outside");
  });

  /**
   * @given A week that runs into the next month.
   * @when Its dates are counted.
   * @then The dates follow on.
   */
  it("counts a week and the days between two dates across a month", () => {
    expect(weekOf("2027-04-27")).toEqual([
      "2027-04-27",
      "2027-04-28",
      "2027-04-29",
      "2027-04-30",
      "2027-05-01",
      "2027-05-02",
      "2027-05-03",
    ]);
    expect(daysBetween("2027-04-27", "2027-05-03")).toBe(6);
  });

  /**
   * @given A split day.
   * @when The time left is counted before, between and after its periods.
   * @then The gap between them is never counted, and nothing is left once the last one ends.
   */
  it("counts the time left over both periods and not the gap", () => {
    const split = scheduleDay("2027-04-27", {
      periods: [period("2027-04-27", "09:00", "12:00"), period("2027-04-27", "16:00", "19:00")],
    });
    const at = (time: string) => Date.parse(`2027-04-27T${time}:00Z`);
    expect(minutesLeft(split, at("10:00"))).toBe(300);
    expect(minutesLeft(split, at("14:00"))).toBe(180);
    expect(minutesLeft(split, at("19:00"))).toBeNull();
    expect(minutesLeft(scheduleDay("2027-04-27", { kind: "day-off" }), at("10:00"))).toBeNull();
    expect(minuteNow(split, at("14:00"))).toBe(14 * 60);
  });

  /**
   * @given A night period.
   * @when Its hours and the present are placed on a line.
   * @then Both count on past midnight.
   */
  it("keeps a night on its own day's scale", () => {
    const night = scheduleDay("2027-04-27", {
      periods: [period("2027-04-27", "22:00", "06:00")],
    });
    expect(scaleOf([night], { from: 7, to: 20 })).toEqual([7, 30]);
    expect(minuteNow(night, Date.parse("2027-04-28T01:00:00Z"))).toBe(25 * 60);
  });

  /**
   * @given Five weeks ahead with a changed day, a day off and a Holiday.
   * @when What is coming is looked up from today.
   * @then The first of each after today is given with how far it is.
   */
  it("finds the next changed day, day off and Holiday after today", () => {
    const days = scheduleDays("2027-04-27", "2027-05-31", (date) => {
      if (date === "2027-04-27") return { changed: true };
      if (date === "2027-04-29") return { changed: true };
      if (date === "2027-05-01") return { kind: "day-off" };
      if (date === "2027-05-03") return { kind: "holiday", holidays: [holiday] };
      return {};
    });
    const coming = comingUp(days, "2027-04-27");
    expect(coming.map(({ what, day, away }) => [what, day.date, away])).toEqual([
      ["changed", "2027-04-29", 2],
      ["off", "2027-05-01", 4],
      ["holiday", "2027-05-03", 6],
    ]);
    expect(firstHoliday(days)?.date).toBe("2027-05-03");
  });

  /**
   * @given A week with two equal stretches split by a changed day.
   * @when The days are joined into bands.
   * @then Only equal neighbours join.
   */
  it("joins equal neighbouring days into one band", () => {
    const days = scheduleDays("2027-04-27", "2027-05-03", (date) =>
      date === "2027-04-29" ? { changed: true } : date >= "2027-05-01" ? { kind: "day-off" } : {},
    );
    expect(bands(days).map(({ day, span }) => [day.date, span])).toEqual([
      ["2027-04-27", 2],
      ["2027-04-29", 1],
      ["2027-04-30", 1],
      ["2027-05-01", 3],
    ]);
  });

  /**
   * @given A night during which the clock goes forward an hour.
   * @when The present is placed on its scale.
   * @then It falls where the wall clock reads, not an hour before.
   */
  it("follows the wall clock across a clock change", () => {
    const night = scheduleDay("2027-03-27", {
      timeZone: "Europe/London",
      periods: [period("2027-03-27", "22:00", "06:00", { endsAt: "2027-03-28T05:00:00.000Z" })],
    });
    expect(minuteNow(night, Date.parse("2027-03-28T02:00:00Z"))).toBe(27 * 60);
  });

  /**
   * @given Dates from an address.
   * @when They are read.
   * @then A date outside the years the screens count in is dropped.
   */
  it("takes no date from an address that it cannot count from", () => {
    expect(scheduleDate.parse("2027-04-27")).toBe("2027-04-27");
    expect(scheduleDate.parse("9999-12-30")).toBeUndefined();
    expect(scheduleDate.parse("0001-01-01")).toBeUndefined();
    expect(scheduleDate.parse("2027-02-31")).toBeUndefined();
  });

  /**
   * @given A week with a night, which makes every hour short on the calendar.
   * @when A short changed day is measured.
   * @then Its words do not fit, while an ordinary week fits.
   */
  it("knows when a block is too short for its words", () => {
    const night = scheduleDay("2027-04-28", { periods: [period("2027-04-28", "22:00", "06:00")] });
    const short = scheduleDay("2027-04-27", {
      changed: true,
      periods: [period("2027-04-27", "09:00", "13:00")],
    });
    expect(hoursFit([scheduleDay("2027-04-27")], computer)).toBe(true);
    expect(hoursFit([short, night], computer)).toBe(false);
  });

  /**
   * @given A four-hour block on the calendar.
   * @when It is measured for each clock.
   * @then The 12-hour times, which take more room, leave none for words sooner.
   */
  it("leaves words out sooner on the 12-hour clock", () => {
    const four = scheduleDay("2027-04-27", {
      periods: [period("2027-04-27", "09:00", "13:00")],
    });
    expect(blockFits(four, 0, [7, 24], computer)).toBe(true);
    expect(blockFits(four, 0, [7, 24], { ...computer, twelve: true })).toBe(false);
  });

  /**
   * @given A split day with an hour between its periods.
   * @when It is measured on each screen and clock.
   * @then The two stand apart wherever each one's hours clear the next, with room to see the gap.
   */
  it("knows when the two blocks of a split day stand apart", () => {
    const split = scheduleDay("2027-04-30", {
      periods: [period("2027-04-30", "09:00", "12:00"), period("2027-04-30", "13:00", "17:00")],
    });
    // A night in the week stretches the scale, and the split day keeps its gap.
    expect(splitFits(split, [7, 30], computer)).toBe(true);
    expect(splitFits(split, [7, 30], phone)).toBe(true);
    expect(splitFits(split, [7, 30], { ...computer, twelve: true })).toBe(true);
    expect(splitFits(split, [7, 20], { ...phone, twelve: true })).toBe(true);
    expect(splitFits(split, [7, 30], { ...phone, twelve: true })).toBe(false);
  });

  /**
   * @given A split day whose second period ends as the calendar does.
   * @when It is measured.
   * @then The second block, held inside the column, may not reach back into the first.
   */
  it("counts a late block as held to the foot of the column", () => {
    const late = scheduleDay("2027-04-30", {
      periods: [period("2027-04-30", "15:00", "17:00"), period("2027-04-30", "18:00", "20:00")],
    });
    expect(splitFits(late, [7, 20], { desk: false, wide: false, twelve: true })).toBe(false);
    expect(splitFits(late, [7, 20], { desk: true, wide: true, twelve: false })).toBe(true);
  });

  /**
   * @given A split day at another Branch in an ordinary week.
   * @when Its blocks are measured on a phone and on a computer.
   * @then A block keeps words only where a place that wraps fits under its hours.
   */
  it("gives a split block no words it cannot hold", () => {
    const split = scheduleDay("2027-04-30", {
      periods: [period("2027-04-30", "09:00", "12:00"), period("2027-04-30", "13:00", "17:00")],
    });
    expect(blockFits(split, 0, [7, 20], phone)).toBe(false);
    expect(blockFits(split, 1, [7, 20], phone)).toBe(false);
    expect(blockFits(split, 1, [7, 20], computer)).toBe(true);
    expect(hoursFit([split], computer)).toBe(false);
  });

  /**
   * @given A split day on the 12-hour clock, on a screen too narrow for a time on one line.
   * @when Its blocks are measured.
   * @then The wrapped hours are given their full height.
   */
  it("allows for the height of wrapped hours in a narrow column", () => {
    const split = scheduleDay("2027-04-30", {
      periods: [period("2027-04-30", "09:00", "12:00"), period("2027-04-30", "13:00", "17:00")],
    });
    // 82 pixels of hours from 09:00 reach past 13:00 on a scale this long.
    expect(splitFits(split, [7, 22], { desk: true, wide: false, twelve: true })).toBe(false);
  });
});
