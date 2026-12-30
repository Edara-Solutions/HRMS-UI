import { describe, expect, it } from "bun:test";

import { period } from "../../../../test/shift-assignment-fixtures";
import { changedDays } from "./history";

const said = (before: ReturnType<typeof period>[], after: ReturnType<typeof period>[]) =>
  changedDays(before, after).map((change) => [
    change.from,
    change.to,
    change.before?.shiftName ?? null,
    change.after?.shiftName ?? null,
  ]);

describe("The days a change touches", () => {
  /**
   * @given A Shift for good, and the same broken by a week of another.
   * @when The two are compared.
   * @then Only that week is said to change.
   */
  it("names the stretch another Shift takes", () => {
    expect(
      said(
        [period("office", "2026-12-01")],
        [
          period("office", "2026-12-01", "2026-12-06"),
          period("night", "2026-12-07", "2026-12-13"),
          period("office", "2026-12-14"),
        ],
      ),
    ).toEqual([["2026-12-07", "2026-12-13", "Office", "Night"]]);
  });

  /**
   * @given Two Shifts in a row, and a removal of both.
   * @when The two are compared.
   * @then Each is said with its own days, and one that goes on has no last day.
   */
  it("keeps different changes apart and leaves an open one open", () => {
    expect(
      said([period("office", "2026-12-01", "2026-12-06"), period("night", "2026-12-07")], []),
    ).toEqual([
      ["2026-12-01", "2026-12-06", "Office", null],
      ["2026-12-07", null, "Night", null],
    ]);
  });

  /**
   * @given The same Shift told as two periods on one side.
   * @when The two are compared.
   * @then Nothing changes.
   */
  it("says nothing of a Shift merely split", () => {
    expect(
      said(
        [period("office", "2026-12-01")],
        [period("office", "2026-12-01", "2026-12-06"), period("office", "2026-12-07")],
      ),
    ).toEqual([]);
  });

  /**
   * @given A week told as two periods on one side, and another Shift over all of it.
   * @when The two are compared.
   * @then It is said once.
   */
  it("says one change once across a split", () => {
    expect(
      said(
        [period("office", "2026-12-01", "2026-12-06"), period("office", "2026-12-07")],
        [period("night", "2026-12-01")],
      ),
    ).toEqual([["2026-12-01", null, "Office", "Night"]]);
  });
});
