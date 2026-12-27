import { afterEach, describe, expect, it } from "bun:test";

import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";

import { DatePicker } from "./date-picker";

afterEach(cleanup);

function open(props: Partial<Parameters<typeof DatePicker>[0]>) {
  render(<DatePicker id="day" label="Day" value="2027-01-15" onChange={() => {}} {...props} />);
  fireEvent.click(screen.getByRole("button", { name: "Day" }));
  return screen.getByRole("dialog");
}

describe("DatePicker", () => {
  /**
   * @given An Arabic picker on a screen whose numbers are Western.
   * @when Its calendar is opened.
   * @then The month's heading and the days are named with Western digits.
   */
  it("uses the asked digits in the calendar", () => {
    const calendar = within(open({ locale: "ar", numberingSystem: "latn" }));

    const grid = calendar.getByRole("grid");
    expect(grid).toHaveAccessibleName(/2027/);
    const labels = within(grid)
      .getAllByRole("button")
      .map((day) => day.getAttribute("aria-label"));
    expect(labels.join()).toContain("2027");
    expect(`${grid.getAttribute("aria-label")}${labels.join()}`).not.toMatch(/[\u0660-\u0669]/);
  });

  /**
   * @given A today that is not the machine's.
   * @when The calendar is opened.
   * @then That day is the one marked as today.
   */
  it("marks the given day as today", () => {
    const calendar = within(open({ today: "2027-01-20" }));

    expect(calendar.getByRole("button", { name: /20 January 2027/ })).toHaveAttribute(
      "aria-current",
      "date",
    );
    expect(calendar.getByRole("button", { name: /15 January 2027/ })).not.toHaveAttribute(
      "aria-current",
    );
  });

  /**
   * @given No value and a today in another month.
   * @when The calendar is opened.
   * @then It opens on that month.
   */
  it("opens on the month of the given today", () => {
    const calendar = within(open({ value: undefined, today: "2027-03-01" }));

    expect(calendar.getByRole("grid")).toHaveAccessibleName("March 2027");
  });
});
