import { useEffect, useState } from "react";

/** Marks a row's Edit button, so focus can be put back on it. */
export const editButtonProps = (publicId: string) => ({ "data-edit-entry": publicId });

/**
 * Focuses the first match that takes focus. Tables and phone cards render the same controls, and
 * one in the hidden layout does not take it.
 */
export function focusShown(selector: string): boolean {
  for (const element of document.querySelectorAll<HTMLElement>(selector)) {
    element.focus();
    if (document.activeElement === element) return true;
  }
  return false;
}

/**
 * Saving a missing name removes the "Add" link that opened the dialog, so once the save is over
 * focus goes to that row's Edit button: the table's or the phone card's, whichever is shown.
 */
export function useEditFocus(saving: boolean) {
  const [publicId, setPublicId] = useState<string | null>(null);

  useEffect(() => {
    if (saving || publicId === null) return;
    focusShown(`[data-edit-entry="${publicId}"]`);
    setPublicId(null);
  }, [saving, publicId]);

  return setPublicId;
}
