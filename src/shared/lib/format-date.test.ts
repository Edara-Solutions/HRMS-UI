import { describe, expect, it } from "bun:test";

import { usePreferencesStore } from "@/shared/config";

import { formatCalendarDate, todayCalendarDate } from "./format-date";

/**
 * @given Two viewers are on opposite sides of the international date line.
 * @when They read the same date-only hire date.
 * @then The displayed day remains 1 March for both viewers.
 */
it("preserves the hire date independently of the viewer's timezone", () => {
  const original = usePreferencesStore.getState().displayTimeZone;
  try {
    for (const zone of ["Pacific/Honolulu", "Pacific/Kiritimati"]) {
      usePreferencesStore.getState().setDisplayTimeZone(zone);
      expect(formatCalendarDate("2026-03-01", "en")).toBe("1 Mar 2026");
    }
  } finally {
    usePreferencesStore.getState().setDisplayTimeZone(original);
  }
});

describe("todayCalendarDate", () => {
  const lateEvening = new Date("2026-03-01T21:30:00Z");

  it("reads today on the given zone's clock", () => {
    expect(todayCalendarDate("Asia/Dubai", lateEvening)).toBe("2026-03-02");
    expect(todayCalendarDate("America/New_York", lateEvening)).toBe("2026-03-01");
  });

  it("defaults to the viewer's display timezone", () => {
    usePreferencesStore.getState().setDisplayTimeZone("Asia/Dubai");
    expect(todayCalendarDate(undefined, lateEvening)).toBe("2026-03-02");
    usePreferencesStore.getState().setDisplayTimeZone(undefined);
  });
});
