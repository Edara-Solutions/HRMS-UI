import { useState } from "react";

import type { ScheduledPerson } from "../model/assignment";
import { choosing, noSelection, type Selection } from "../model/selection";

/** Who is ticked. */
export function useSelection() {
  const [selected, setSelected] = useState<Selection>(noSelection);
  return {
    selected,
    tick: (changed: Parameters<typeof choosing>[1], on: boolean) =>
      setSelected((before) => choosing(before, changed, on)),
    /** Ticks these and nobody else. */
    only: (people: readonly ScheduledPerson[]) => setSelected(choosing(noSelection, people, true)),
    clear: () => setSelected(noSelection),
  };
}
