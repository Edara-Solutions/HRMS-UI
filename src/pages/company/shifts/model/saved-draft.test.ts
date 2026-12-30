import { describe, expect, it } from "bun:test";

import {
  changedByHand,
  draftProblems,
  draftToDays,
  type ShiftDay,
  worksNights,
} from "@/features/company-shifts";

import { off, officeWeek, work } from "../../../../test/shift-hours-fixtures";
import { draftFromSaved } from "./saved-draft";

const saved = (days: ShiftDay[], repeats: "week" | "rotation") =>
  draftFromSaved({ days, repeats, worksOnHolidays: true });
const nine = work("09:00", "17:00");
const day = work("07:00", "19:00");
const night = work("19:00", "07:00");

/** Small repeatable random numbers, so that a failure can be run again. */
function randomFrom(seed: number) {
  let state = seed;
  return (below: number) => {
    state = (state * 48_271) % 2_147_483_647;
    return state % below;
  };
}

function randomDay(next: (below: number) => number): ShiftDay {
  if (next(3) === 0) return off;
  const times = ["00:00", "06:00", "07:00", "09:00", "12:00", "17:00", "19:00", "22:00"];
  const time = () => times[next(times.length)] ?? "09:00";
  const period = () => ({ start: time(), end: time() });
  return {
    kind: next(4) === 0 ? "remote" : "onsite",
    periods: next(5) === 0 ? [period(), period()] : [period()],
  };
}

describe("A draft of saved hours", () => {
  /**
   * @given A week where most working days share their hours and one differs.
   * @when It becomes a draft.
   * @then The shared hours are the usual ones and the other day keeps its own.
   */
  it("takes the hours most days share as the usual ones", () => {
    const days = [work("10:00", "14:00"), nine, nine, nine, nine, off, off];

    const draft = saved(days, "week");

    expect(draft.usual).toEqual([{ start: "09:00", end: "17:00" }]);
    expect(draft.week[0]?.hours).toEqual([{ start: "10:00", end: "14:00" }]);
    expect(draft.week[1]?.hours).toBe("usual");
    expect(draft.worksOnHolidays).toBe(true);
    expect(draftToDays(draft)).toEqual(days);
  });

  /**
   * @given Days, then nights, then days off, with one remote day.
   * @when It becomes a draft.
   * @then The counts and both sets of hours are read and only the remote day is set by hand.
   */
  it("reads a Rotation of days and nights", () => {
    const days: ShiftDay[] = [
      { kind: "remote", periods: [{ start: "07:00", end: "19:00" }] },
      day,
      night,
      night,
      off,
      off,
    ];

    const draft = saved(days, "rotation");

    expect(draft.pattern).toEqual({ on: "2", nights: "2", off: "2" });
    expect(draft.usual).toEqual([{ start: "07:00", end: "19:00" }]);
    expect(draft.night).toEqual([{ start: "19:00", end: "07:00" }]);
    expect(changedByHand(draft)).toBe(1);
    expect(draftToDays(draft)).toEqual(days);
  });

  /**
   * @given A cycle that is not days, nights and days off in that order.
   * @when It becomes a draft.
   * @then Every day is kept as saved, and its nights keep the night hours.
   */
  it("keeps a cycle of another shape day by day", () => {
    const days = [night, off, day, off, day];

    const draft = saved(days, "rotation");

    expect(draft.pattern).toEqual({ on: "5", nights: "0", off: "0" });
    expect(worksNights(draft)).toBe(true);
    expect(draftToDays(draft)).toEqual(days);
  });

  /**
   * @given Many random weeks and cycles.
   * @when Each becomes a draft and then days again.
   * @then The same days come out.
   */
  it("gives back the same days for any saved hours", () => {
    const next = randomFrom(1);
    for (let run = 0; run < 3000; run += 1) {
      const repeats = run % 2 === 0 ? "week" : "rotation";
      const length = repeats === "week" ? 7 : next(56) + 1;
      // Runs of equal days, so that the patterns are reached too.
      let held = randomDay(next);
      const days = Array.from({ length }, () => {
        if (next(3) === 0) held = randomDay(next);
        return held;
      });
      expect(draftToDays(saved(days, repeats))).toEqual(days);
    }
  });

  /**
   * @given Saved hours of an office week.
   * @when The draft is checked.
   * @then Nothing is wrong.
   */
  it("finds no problem in saved hours", () => {
    const draft = saved(officeWeek(nine), "week");

    expect(draftProblems(draft)).toMatchObject({ noWork: false, usual: null, days: [] });
  });
});
