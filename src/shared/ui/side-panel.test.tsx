import { afterEach, describe, expect, it } from "bun:test";

import { cleanup, fireEvent, render, screen } from "@testing-library/react";

import { SidePanel } from "./side-panel";

const media = window.matchMedia;

afterEach(() => {
  cleanup();
  window.matchMedia = media;
});

describe("A panel that covers the page", () => {
  /**
   * @given A panel over a narrow page, ending in a link.
   * @when Shift and Tab are pressed on its first button.
   * @then Focus goes round to the link.
   */
  it("keeps links among the places Tab reaches", () => {
    window.matchMedia = (query) =>
      Object.assign(new EventTarget(), {
        matches: true,
        media: query,
        onchange: null,
        addListener: () => {},
        removeListener: () => {},
      });
    render(
      <SidePanel title="A day" closeLabel="Close" saving={false} onClose={() => {}}>
        <a href="/company">Correct it</a>
      </SidePanel>,
    );
    const close = screen.getByRole("button", { name: "Close" });
    close.focus();
    fireEvent.keyDown(close, { key: "Tab", shiftKey: true });
    expect(document.activeElement?.textContent).toBe("Correct it");
  });
});
