import { afterEach, describe, expect, it, vi } from "bun:test";

import { zodResolver } from "@hookform/resolvers/zod";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { FormProvider, useForm } from "react-hook-form";

import { usePreferencesStore } from "@/shared/config";

import type { NameRefusal } from "../model/duplicate-name";
import { entryNamesSchema, type EntryNameValues } from "../model/entry-names-form";
import { EntryNameFields } from "./entry-name-fields";

interface HarnessProps {
  initial?: EntryNameValues;
  refusal?: NameRefusal | null;
  focusSecondName?: boolean;
  onSubmit?: (values: EntryNameValues) => void;
}

function Harness({
  initial = { name: "", secondName: "" },
  refusal,
  focusSecondName,
  onSubmit = () => {},
}: HarnessProps) {
  const form = useForm<EntryNameValues>({
    resolver: zodResolver(entryNamesSchema),
    defaultValues: initial,
  });
  return (
    <FormProvider {...form}>
      <form noValidate onSubmit={form.handleSubmit((values) => onSubmit(values))}>
        <EntryNameFields
          idPrefix="job"
          label="Job name"
          requiredMessage="Enter a job name."
          busy={false}
          refusal={refusal}
          focusSecondName={focusSecondName}
        />
        <button type="submit">Save</button>
      </form>
    </FormProvider>
  );
}

const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

afterEach(() => {
  cleanup();
  usePreferencesStore.setState({ locale: "en" });
});

describe("Entry name fields", () => {
  /**
   * @given An empty form read by an English reader.
   * @when Arabic is typed in the main field and the offered second name is opened.
   * @then The link follows the typed language, and the field it opens takes focus.
   */
  it("offers the language that is not typed and moves into it", async () => {
    render(<Harness />);
    expect(screen.getByRole("button", { name: "Add Arabic name" })).toBeInTheDocument();
    expect(screen.getByLabelText("Job name")).not.toHaveAttribute("dir");

    type("Job name", "محاسب");
    expect(screen.getByLabelText("Job name")).toHaveAttribute("dir", "auto");
    fireEvent.click(screen.getByRole("button", { name: "Add English name" }));

    const second = screen.getByLabelText("English name (optional)");
    await waitFor(() => expect(second).toHaveFocus());
    expect(second).not.toHaveAttribute("dir");
  });

  /**
   * @given An empty form read by an Arabic reader.
   * @when It is shown.
   * @then The second name offered is the English one.
   */
  it("offers the language the reader is not using while nothing is typed", () => {
    usePreferencesStore.setState({ locale: "ar" });
    render(<Harness />);
    expect(screen.getByRole("button", { name: "Add English name" })).toBeInTheDocument();
  });

  /**
   * @given Both names typed in English.
   * @when The form is submitted.
   * @then Nothing is submitted and the second field says which letters to use.
   */
  it("refuses two names in one language on the second field", async () => {
    const onSubmit = vi.fn();
    render(<Harness onSubmit={onSubmit} />);
    type("Job name", "Accountant");
    fireEvent.click(screen.getByRole("button", { name: "Add Arabic name" }));
    type("Arabic name (optional)", "Bookkeeper");
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Use Arabic letters here. The name above is already in English.",
    );
    expect(screen.getByLabelText("Arabic name (optional)")).toHaveAttribute("aria-invalid", "true");
    expect(onSubmit).not.toHaveBeenCalled();
  });

  /**
   * @given A submit refused because both names are in English.
   * @when The main name is corrected to Arabic.
   * @then The language error on the second name goes away without another submit.
   */
  it("re-checks the second name when the main name changes", async () => {
    render(<Harness initial={{ name: "Accountant", secondName: "Bookkeeper" }} />);
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByRole("alert")).toBeInTheDocument();

    type("Job name", "محاسب");

    await waitFor(() => expect(screen.queryByRole("alert")).not.toBeInTheDocument());
  });

  /**
   * @given A form with the second name closed.
   * @when The server's refusal lands on the second name.
   * @then The field opens, takes focus and shows the message.
   */
  it("opens and focuses the refused field", async () => {
    const initial = { name: "Accountant", secondName: "" };
    const { rerender } = render(<Harness initial={initial} />);
    rerender(<Harness initial={initial} refusal={{ field: "secondName", message: "Taken." }} />);

    const second = screen.getByLabelText("Arabic name (optional)");
    await waitFor(() => expect(second).toHaveFocus());
    expect(second).toHaveAccessibleDescription("Taken.");
  });

  /**
   * @given The second name just opened, its focus due on the next frame.
   * @when The server's refusal lands on the main name before that frame.
   * @then The main name takes focus and keeps it, also once the refusal clears.
   */
  it("keeps focus on the refused field when the second name was just opened", async () => {
    const { rerender } = render(<Harness />);
    fireEvent.click(screen.getByRole("button", { name: "Add Arabic name" }));
    rerender(<Harness refusal={{ field: "name", message: "Taken." }} />);

    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(screen.getByLabelText("Job name")).toHaveFocus();

    rerender(<Harness />);
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(screen.getByLabelText("Job name")).toHaveFocus();
  });

  /**
   * @given A refusal shown on the main name.
   * @when The second name is opened.
   * @then It takes focus.
   */
  it("focuses the second name opened while a refusal shows", async () => {
    render(<Harness refusal={{ field: "name", message: "Taken." }} />);
    fireEvent.click(screen.getByRole("button", { name: "Add Arabic name" }));
    await waitFor(() => expect(screen.getByLabelText("Arabic name (optional)")).toHaveFocus());
  });
});
