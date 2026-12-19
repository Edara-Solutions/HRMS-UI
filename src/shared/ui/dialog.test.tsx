import { afterEach, describe, expect, it, vi } from "bun:test";

import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useState } from "react";

import { Dialog, DialogTitle, useDialogIds } from "./dialog";

afterEach(cleanup);

function DialogHarness() {
  const [open, setOpen] = useState(false);
  const { titleId } = useDialogIds();

  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Open
      </button>
      <Dialog open={open} onClose={() => setOpen(false)} titleId={titleId}>
        <DialogTitle id={titleId}>Settings</DialogTitle>
      </Dialog>
    </>
  );
}

describe("Dialog focus management", () => {
  it("returns focus to the trigger when the dialog closes", async () => {
    render(<DialogHarness />);

    const trigger = screen.getByRole("button", { name: "Open" });
    trigger.focus();
    fireEvent.click(trigger);

    expect(screen.getByRole("dialog")).toHaveFocus();

    fireEvent.keyDown(document, { key: "Escape" });

    // Focus returns to the trigger immediately; the panel itself stays mounted
    // briefly to play its exit transition before unmounting.
    expect(trigger).toHaveFocus();
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });
});

/** A trigger that stays disabled while the work its dialog started is still settling. */
function SavingHarness() {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const { titleId } = useDialogIds();

  return (
    <>
      <button type="button" disabled={busy} onClick={() => setOpen(true)}>
        Add contact
      </button>
      <button type="button" onClick={() => setBusy(false)}>
        Finish saving
      </button>
      <Dialog open={open} onClose={() => setOpen(false)} titleId={titleId}>
        <DialogTitle id={titleId}>New contact</DialogTitle>
        <button
          type="button"
          onClick={() => {
            setBusy(true);
            setOpen(false);
          }}
        >
          Save
        </button>
      </Dialog>
    </>
  );
}

describe("Dialog focus return to a trigger that is briefly disabled", () => {
  it("lands on the trigger once it can take focus again", async () => {
    render(<SavingHarness />);
    const trigger = screen.getByRole("button", { name: "Add contact" });
    trigger.focus();
    fireEvent.click(trigger);

    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(trigger).toBeDisabled();
    expect(trigger).not.toHaveFocus();

    fireEvent.click(screen.getByRole("button", { name: "Finish saving", hidden: true }));
    await waitFor(() => expect(trigger).toHaveFocus());
  });

  it("does not take focus back once the person has moved on", async () => {
    render(<SavingHarness />);
    const trigger = screen.getByRole("button", { name: "Add contact" });
    trigger.focus();
    fireEvent.click(trigger);
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    const elsewhere = screen.getByRole("button", { name: "Finish saving", hidden: true });
    elsewhere.focus();
    fireEvent.click(elsewhere);

    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(elsewhere).toHaveFocus();
  });
});

describe("Dialog open and close transitions", () => {
  afterEach(() => vi.restoreAllMocks());

  it("still unmounts when the entrance frame lands after the dialog has closed", async () => {
    // Under concurrent rendering the entrance frame can fire after `open` has flipped back,
    // before the effect that would cancel it runs. Replay that order directly.
    const frames: FrameRequestCallback[] = [];
    vi.spyOn(window, "requestAnimationFrame").mockImplementation((callback) => {
      frames.push(callback);
      return frames.length;
    });
    vi.spyOn(window, "cancelAnimationFrame").mockImplementation(() => {});
    render(<DialogHarness />);

    fireEvent.click(screen.getByRole("button", { name: "Open" }));
    fireEvent.keyDown(document, { key: "Escape" });
    act(() => {
      for (const frame of frames.splice(0)) frame(performance.now());
    });

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });
});
