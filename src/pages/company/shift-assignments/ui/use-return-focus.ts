import { useEffect, useRef, useState } from "react";

import type { ReturnTo } from "./use-assignment";

/** Focuses the person's button that is on screen; the list is drawn once for each width. */
function focusPerson(publicId: string) {
  for (const button of document.querySelectorAll<HTMLElement>(`[data-person="${publicId}"]`)) {
    button.focus();
    if (document.activeElement === button) return true;
  }
  return false;
}

/** Puts the focus back where the reader was once the form over the list has closed. */
export function useReturnFocus() {
  const [returnTo, setReturnTo] = useState<ReturnTo | null>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const barRef = useRef<HTMLButtonElement>(null);
  const savedRef = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    if (returnTo === null) return;
    setReturnTo(null);
    if (returnTo === "bar") {
      if (barRef.current) barRef.current.focus();
      else titleRef.current?.focus({ preventScroll: true });
    } else if (!focusPerson(returnTo.person)) {
      // Someone who has left the filtered list leaves the focus to the message.
      if (savedRef.current) savedRef.current.focus();
      else titleRef.current?.focus({ preventScroll: true });
    }
  }, [returnTo]);

  return { returnTo: setReturnTo, titleRef, barRef, savedRef };
}
