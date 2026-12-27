import { afterEach, describe, expect, it, vi } from "bun:test";

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { type FormEvent, useState } from "react";

import { TimePicker } from "./time-picker";

afterEach(cleanup);

function Harness({
  initial,
  clock,
  onChange = () => {},
  onSubmit = () => {},
}: {
  initial?: string;
  clock?: "12h";
  onChange?: (value: string | undefined) => void;
  onSubmit?: (value: string | undefined) => void;
}) {
  const [value, setValue] = useState(initial);
  return (
    <form
      onSubmit={(event: FormEvent) => {
        event.preventDefault();
        onSubmit(value);
      }}
    >
      <TimePicker
        aria-label="Start"
        clock={clock}
        value={value}
        onChange={(next) => {
          setValue(next);
          onChange(next);
        }}
      />
      <button type="button" onClick={() => setValue("07:15")}>
        Replace
      </button>
    </form>
  );
}

const box = () => screen.getByRole<HTMLInputElement>("combobox", { name: "Start" });

function type(text: string) {
  fireEvent.change(box(), { target: { value: text } });
  fireEvent.blur(box());
}

describe("TimePicker", () => {
  /**
   * @given An empty box on a 24-hour clock.
   * @when A time is typed in a short, long, Arabic or 12-hour form and the box is left.
   * @then The box shows it as HH:mm, reports that value and is not marked invalid.
   */
  it.each([
    ["9", "09:00"],
    ["930", "09:30"],
    ["9:30", "09:30"],
    ["21:30", "21:30"],
    ["2130", "21:30"],
    ["9pm", "21:00"],
    ["12am", "00:00"],
    ["12 PM", "12:00"],
    ["٩:١٥", "09:15"],
  ])("reads %s as %s when the box is left", (typed, time) => {
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);

    type(typed);

    expect(box().value).toBe(time);
    expect(onChange).toHaveBeenLastCalledWith(time);
    expect(box()).not.toHaveAttribute("aria-invalid");
  });

  /**
   * @given A box holding a time.
   * @when Text that is not a time is typed and the box is left.
   * @then The text stays, an error explains it and the value becomes empty.
   */
  it.each(["25", "9:75", "13pm", "noon"])(
    "keeps %s in the box and reports it as invalid",
    (typed) => {
      const onChange = vi.fn();
      render(<Harness initial="09:00" onChange={onChange} />);

      type(typed);

      expect(box().value).toBe(typed);
      expect(box()).toHaveAttribute("aria-invalid", "true");
      expect(screen.getByRole("alert")).toHaveTextContent("Enter a time");
      expect(onChange).toHaveBeenLastCalledWith(undefined);
    },
  );

  /**
   * @given A box holding unreadable text.
   * @when Its owner sets another time.
   * @then The box shows that time and the error is gone.
   */
  it("shows a value given from outside in place of unreadable text", () => {
    render(<Harness initial="09:00" />);
    type("noon");

    fireEvent.click(screen.getByRole("button", { name: "Replace" }));

    expect(box().value).toBe("07:15");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  /**
   * @given A time that is not on a half hour.
   * @when The arrow keys open the list and move down once, then Enter is pressed.
   * @then The list starts at the current time, the next one is chosen and the list closes.
   */
  it("opens the list at the current value and picks with the keyboard", () => {
    const onChange = vi.fn();
    render(<Harness initial="09:10" onChange={onChange} />);

    fireEvent.keyDown(box(), { key: "ArrowDown" });
    expect(screen.getByRole("option", { name: "09:10" })).toHaveAttribute("aria-selected", "true");

    fireEvent.keyDown(box(), { key: "ArrowDown" });
    fireEvent.keyDown(box(), { key: "Enter" });

    expect(onChange).toHaveBeenLastCalledWith("09:30");
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
  });

  /**
   * @given The list open at the current time.
   * @when Another time is typed and Enter is pressed.
   * @then The typed time is taken.
   */
  it("takes a typed time, not a listed one, when Enter is pressed in the open list", () => {
    const onChange = vi.fn();
    render(<Harness initial="09:00" onChange={onChange} />);
    fireEvent.click(box());

    fireEvent.change(box(), { target: { value: "1012" } });
    fireEvent.keyDown(box(), { key: "Enter" });

    expect(onChange).toHaveBeenLastCalledWith("10:12");
    expect(box().value).toBe("10:12");
  });

  /**
   * @given The list open.
   * @when Escape is pressed twice.
   * @then The first closes the list and is handled; the second is left for whatever holds the box.
   */
  it("closes only the list on Escape, and marks the key as handled", () => {
    render(<Harness initial="09:00" />);
    fireEvent.click(box());

    const handled = !fireEvent.keyDown(box(), { key: "Escape" });

    expect(handled).toBe(true);
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
    expect(fireEvent.keyDown(box(), { key: "Escape" })).toBe(true);
  });

  /**
   * @given A typed time and the list closed.
   * @when Enter is pressed and the form is submitted.
   * @then The key is left to the form, which receives the typed time.
   */
  it("submits the form with the typed time when Enter is pressed with the list closed", () => {
    const onSubmit = vi.fn();
    render(<Harness onSubmit={onSubmit} />);
    fireEvent.change(box(), { target: { value: "9" } });

    const notPrevented = fireEvent.keyDown(box(), { key: "Enter" });
    fireEvent.submit(box());

    expect(notPrevented).toBe(true);
    expect(onSubmit).toHaveBeenCalledWith("09:00");
  });

  /**
   * @given An empty box on a 12-hour clock.
   * @when A time is typed with or without its half of the day, in English or Arabic, and the box is left.
   * @then The value is reported as HH:mm and shown with its half of the day.
   */
  it.each([
    ["5pm", "17:00", "5:00 PM"],
    ["5:30 م", "17:30", "5:30 PM"],
    ["17:30", "17:30", "5:30 PM"],
    ["5", "05:00", "5:00 AM"],
    ["12am", "00:00", "12:00 AM"],
    ["12 م", "12:00", "12:00 PM"],
  ])("on a 12-hour clock reads %s and shows it", (typed, time, shown) => {
    const onChange = vi.fn();
    render(<TimePicker aria-label="Start" clock="12h" value={undefined} onChange={onChange} />);
    const input = screen.getByRole<HTMLInputElement>("combobox", { name: "Start" });

    fireEvent.change(input, { target: { value: typed } });
    fireEvent.blur(input);

    expect(onChange).toHaveBeenLastCalledWith(time);
    expect(input).not.toHaveAttribute("aria-invalid");
    cleanup();
    render(<TimePicker aria-label="Start" clock="12h" value={time} onChange={() => {}} />);
    expect(screen.getByRole<HTMLInputElement>("combobox").value).toBe(shown);
  });

  /**
   * @given An empty box on a 24-hour clock.
   * @when A time is typed with the Arabic word for morning, then for evening.
   * @then Each is shown as the matching 24-hour time.
   */
  it("accepts Arabic halves of the day on a 24-hour clock", () => {
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);

    type("9:15 ص");
    expect(box().value).toBe("09:15");
    type("9:15 م");

    expect(box().value).toBe("21:15");
  });

  /**
   * @given Arabic words for the halves of the day.
   * @when The list opens.
   * @then The box and the list use those words and the box reads from right to left.
   */
  it("lists the times with the words it was given", () => {
    render(
      <TimePicker
        aria-label="Start"
        clock="12h"
        value="17:00"
        onChange={() => {}}
        text={{ am: "ص", pm: "م" }}
      />,
    );
    const input = screen.getByRole<HTMLInputElement>("combobox", { name: "Start" });
    expect(input.value).toBe("5:00 م");
    expect(input).toHaveAttribute("dir", "rtl");

    fireEvent.click(input);

    expect(screen.getByRole("option", { name: "9:00 ص" })).toBeInTheDocument();
  });

  /**
   * @given A box on a 12-hour clock.
   * @when A time is typed into it and the box is left.
   * @then The same box shows that time with its half of the day.
   */
  it("shows a typed time in the box it was typed into", () => {
    render(<Harness clock="12h" initial="09:00" />);

    type("530pm");

    expect(box().value).toBe("5:30 PM");
  });

  /**
   * @given The list open.
   * @when A time is chosen with the mouse.
   * @then That time is taken and the list closes.
   */
  it("takes a time chosen with the mouse", () => {
    const onChange = vi.fn();
    render(<Harness initial="09:00" onChange={onChange} />);
    fireEvent.click(box());
    const option = screen.getByRole("option", { name: "10:30" });

    fireEvent.mouseDown(option);
    fireEvent.click(option);

    expect(onChange).toHaveBeenLastCalledWith("10:30");
    expect(box().value).toBe("10:30");
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
  });

  /**
   * @given A note for some of the times.
   * @when The list is opened.
   * @then Those times say it and the others do not.
   */
  it("notes listed times when asked to", () => {
    render(
      <TimePicker
        aria-label="Start"
        value={undefined}
        onChange={() => {}}
        describeOption={(time) => (time === "00:30" ? "next day" : undefined)}
      />,
    );

    fireEvent.click(box());

    expect(screen.getByRole("option", { name: "00:30 next day" })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "01:00" })).toBeInTheDocument();
  });
});
