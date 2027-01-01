import { describe, expect, it } from "bun:test";

import { NOTIFICATION_CATALOG, type NotificationRoute } from "../model/notification-catalog";

const opens = (typeKey: string, params: Record<string, unknown>) =>
  NOTIFICATION_CATALOG.get(typeKey)?.route?.(null, params);

const mine = (search: { day?: string; holidaysOf?: number }): NotificationRoute => ({
  to: "/company/me/schedule",
  search,
});
const team = (day: string): NotificationRoute => ({
  to: "/company/me/team-schedule",
  search: { day },
});

describe("schedule notices", () => {
  /**
   * @given Each notice about the reader's own schedule.
   * @when It is opened.
   * @then The schedule opens on the first day it affects.
   */
  it.each([
    ["company.shift-assigned", { date: "2027-05-02" }, "2027-05-02"],
    ["company.shift-change-cancelled", { date: "2027-05-02" }, "2027-05-02"],
    ["company.shift-hours-changed", { date: "2027-05-02" }, "2027-05-02"],
    ["company.day-changed", { date: "2027-05-02" }, "2027-05-02"],
    ["company.shift-temporary", { startsOn: "2027-05-02", endsOn: "2027-05-09" }, "2027-05-02"],
    ["company.holiday-added", { startsOn: "2027-05-02", endsOn: "2027-05-03" }, "2027-05-02"],
    ["company.holiday-moved", { startsOn: "2027-05-02", endsOn: "2027-05-03" }, "2027-05-02"],
    ["company.holiday-cancelled", { startsOn: "2027-05-02" }, "2027-05-02"],
    ["company.schedule-corrected", { startsOn: "2027-05-02", endsOn: null }, "2027-05-02"],
  ])("opens %s on the first affected day", (typeKey, params, day) => {
    expect(opens(typeKey, params)).toEqual(mine({ day }));
  });

  /**
   * @given A notice about the schedules of people who report to the reader.
   * @when It is opened.
   * @then The team's week opens on the first day it affects.
   */
  it.each([
    "company.report-day-changed",
    "company.report-schedule-changed",
    "company.reports-schedules-changed",
    "company.reports-schedules-corrected",
  ])("opens the team's week for %s", (typeKey) => {
    expect(opens(typeKey, { date: "2027-05-02", count: 3 })).toEqual(team("2027-05-02"));
  });

  /**
   * @given A notice about a year of Holidays.
   * @when It is opened.
   * @then The schedule is asked to open on that year's first Holiday.
   */
  it("asks the schedule for the year's first Holiday", () => {
    expect(opens("company.holidays-added", { year: 2028 })).toEqual(mine({ holidaysOf: 2028 }));
  });

  /**
   * @given A schedule notice without a readable date.
   * @when It is opened.
   * @then The schedule opens as it is.
   */
  it("opens the schedule itself when a notice names no date it can read", () => {
    expect(opens("company.day-changed", {})).toEqual(mine({}));
    expect(opens("company.report-day-changed", { date: "soon" })).toEqual({
      to: "/company/me/team-schedule",
      search: {},
    });
  });
});
