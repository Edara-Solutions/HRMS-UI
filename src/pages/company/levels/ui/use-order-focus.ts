import { useLayoutEffect, useRef } from "react";

import { focusShown } from "@/features/company-entry-names";

export type LevelControl = "handle" | "up" | "down";

const fallbacks: Record<LevelControl, LevelControl[]> = {
  handle: ["handle"],
  up: ["up", "down"],
  down: ["down", "up"],
};

/**
 * Reordering can take focus from the control that was used: its row moves, or the button becomes
 * disabled at an end of the list. This puts it back on that row, on the opposite button if need be,
 * until the move has `settled`.
 */
export function useOrderFocus(order: string, settled: boolean) {
  const used = useRef<{ publicId: string; control: LevelControl } | null>(null);

  useLayoutEffect(() => {
    const wanted = used.current;
    if (!order || !wanted) return;
    const active = document.activeElement;
    const lost =
      !active ||
      active === document.body ||
      (active instanceof HTMLButtonElement && active.disabled);
    if (lost)
      fallbacks[wanted.control].some((control) =>
        focusShown(
          `[data-level="${wanted.publicId}"][data-level-control="${control}"]:not(:disabled)`,
        ),
      );
    if (settled) used.current = null;
  }, [order, settled]);

  return (publicId: string, control: LevelControl) => {
    used.current = { publicId, control };
  };
}
