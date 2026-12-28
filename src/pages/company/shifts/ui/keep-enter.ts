import type { KeyboardEvent } from "react";

/** Enter in a time box or on a checkbox settles that control; only `saves` may send the form. */
export function keepEnter(event: KeyboardEvent, saves?: Element | null) {
  const { key, target } = event;
  if (key === "Enter" && target instanceof HTMLInputElement && target !== saves) {
    event.preventDefault();
  }
}
