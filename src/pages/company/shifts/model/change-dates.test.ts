import { describe, expect, it } from "bun:test";

import { changeDates } from "./change-dates";

const today = "2026-12-27";
const read = (when: Parameters<typeof changeDates>[0]) => changeDates(when, today);

describe("When a change starts", () => {
  /**
   * @given Each of the three choices filled in.
   * @when The dates are read.
   * @then Today, one date, or a first and a last day come out.
   */
  it("reads the three choices", () => {
    expect(read({ kind: "today" })).toEqual({ dates: { startsOn: today } });
    expect(read({ kind: "date", from: "2027-01-04", to: "2027-01-02" })).toEqual({
      dates: { startsOn: "2027-01-04" },
    });
    expect(read({ kind: "while", from: "2027-01-04", to: "2027-01-04" })).toEqual({
      dates: { startsOn: "2027-01-04", endsOn: "2027-01-04" },
    });
  });

  /**
   * @given Dates that are missing, past or the wrong way round.
   * @when They are read.
   * @then Each problem is told on its own date.
   */
  it("tells what is wrong with a date", () => {
    expect(read({ kind: "date" })).toEqual({ from: { code: "missing" } });
    expect(read({ kind: "date", from: "2026-12-26" })).toEqual({ from: { code: "past" } });
    expect(read({ kind: "while", from: "2027-01-04" })).toEqual({ to: { code: "missing" } });
    expect(read({ kind: "while", from: "2027-01-04", to: "2027-01-03" })).toEqual({
      to: { code: "before" },
    });
  });
});
