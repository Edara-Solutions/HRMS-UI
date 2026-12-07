import { describe, expect, it } from "vitest";
import { usePreferencesStore } from "@/shared/config";
import { todayCalendarDate } from "./format-date";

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
