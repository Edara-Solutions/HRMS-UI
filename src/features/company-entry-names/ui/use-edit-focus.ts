import { useEffect, useState } from "react";

/** Marks a row's Edit button, so focus can be put back on it. */
export const editButtonProps = (publicId: string) => ({ "data-edit-entry": publicId });

/**
 * Saving a missing name removes the "Add" link that opened the dialog, so once the save is over
 * focus goes to that row's Edit button: the table's or the phone card's, whichever is shown.
 */
export function useEditFocus(saving: boolean) {
  const [publicId, setPublicId] = useState<string | null>(null);

  useEffect(() => {
    if (saving || publicId === null) return;
    const selector = `[data-edit-entry="${publicId}"]`;
    for (const button of document.querySelectorAll<HTMLElement>(selector)) {
      button.focus();
      // A hidden button does not take focus.
      if (document.activeElement === button) break;
    }
    setPublicId(null);
  }, [saving, publicId]);

  return setPublicId;
}
