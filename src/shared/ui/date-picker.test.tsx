import { afterEach, describe, expect, it, vi } from "bun:test";

import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";

import { DatePicker } from "./date-picker";

afterEach(cleanup);

function open(props: Partial<Parameters<typeof DatePicker>[0]>) {
  render(<DatePicker id="day" label="Day" value="2027-01-15" onChange={() => {}} {...props} />);
  fireEvent.click(screen.getByRole("button", { name: "Day" }));
  return screen.getByRole("dialog");
}

function openFrom(props: {
  value?: string;
  min?: string;
  weekStartsOn?: 0 | 1;
  onChange?: (value?: string) => void;
}) {
  const { onChange = () => {}, value, ...rest } = props;
  render(<DatePicker id="from" label="From" value={value} onChange={onChange} {...rest} />);
  fireEvent.click(screen.getByRole("button", { name: "From" }));
}

const day = (name: RegExp) => screen.getByRole("button", { name });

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

  /**
   * @given A chosen date and no earliest date.
   * @when The calendar opens.
   * @then The first day of the month can be chosen.
   */
  it("leaves every day open to choose when there is no earliest date", () => {
    openFrom({ value: "2027-01-15" });

    expect(day(/ 1 January 2027/)).toBeEnabled();
  });

  /**
   * @given An earliest date in the middle of the month.
   * @when The calendar opens.
   * @then The day before it is disabled and the date itself can be chosen.
   */
  it("disables the days before the earliest date", () => {
    openFrom({ value: "2027-01-15", min: "2027-01-10" });

    expect(day(/ 9 January 2027/)).toBeDisabled();
    expect(day(/ 10 January 2027/)).toBeEnabled();
  });

  /**
   * @given A chosen date before the earliest one.
   * @when The calendar opens, then a later day is chosen.
   * @then Apply is off until the later day is chosen, which is then applied.
   */
  it("refuses to apply a date that is already before the earliest one", () => {
    const onChange = vi.fn();
    openFrom({ value: "2027-01-05", min: "2027-01-10", onChange });

    expect(screen.getByRole("button", { name: "Apply date" })).toBeDisabled();

    fireEvent.click(day(/ 12 January 2027/));
    fireEvent.click(screen.getByRole("button", { name: "Apply date" }));

    expect(onChange).toHaveBeenCalledWith("2027-01-12");
  });

  const columns = () =>
    Array.from(screen.getByRole("grid").previousElementSibling?.children ?? []).map(
      (cell) => cell.textContent,
    );

  /**
   * @given No choice of first weekday.
   * @when The calendar opens.
   * @then Its first column is Monday.
   */
  it("starts the week on Monday unless told otherwise", () => {
    openFrom({ value: "2027-01-15" });

    expect(columns()[0]).toBe("Mon");
  });

  /**
   * @given A week that starts on Sunday.
   * @when The calendar opens on January 2027.
   * @then Its first column is Sunday and 1 January is under Friday.
   */
  it("starts the week on Sunday when asked, with each date under its own weekday", () => {
    openFrom({ value: "2027-01-15", weekStartsOn: 0 });

    expect(columns()[0]).toBe("Sun");
    // 1 January 2027 was a Friday, the sixth column of a week that starts on Sunday.
    const grid = screen.getByRole("grid", { name: "January 2027" });
    expect(grid.children[5]).toHaveAccessibleName(/Friday,? 1 January 2027/);
  });

  /**
   * @given No chosen date and an earliest date in a later month.
   * @when The calendar opens.
   * @then It shows the month of the earliest date.
   */
  it("opens on the month of the earliest date when nothing is chosen and it is later", () => {
    openFrom({ min: "2099-03-10" });

    expect(screen.getByRole("grid", { name: "March 2099" })).toBeInTheDocument();
  });
});
