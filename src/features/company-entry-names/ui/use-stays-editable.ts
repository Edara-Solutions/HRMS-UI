import { useState } from "react";

/**
 * Whether a dialog shows its form. One that was open to typing keeps it, and what was typed, when
 * saving closes meanwhile: the form's Save is what closes then.
 */
export function useStaysEditable(dialog: object | null, mayEdit: boolean) {
  const [edited, setEdited] = useState<object | null>(null);
  if (mayEdit && dialog && edited !== dialog) setEdited(dialog);
  return mayEdit || (dialog !== null && edited === dialog);
}
