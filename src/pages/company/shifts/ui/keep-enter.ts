import type { KeyboardEvent } from "react";

/** Enter in a time box or on a checkbox settles that control; only the boxes matching `saves` may send the form. */
export function keepEnter(event: KeyboardEvent, saves?: string) {
  const { key, target } = event;
  if (key === "Enter" && target instanceof HTMLInputElement && !(saves && target.matches(saves))) {
    event.preventDefault();
  }
}
