import type { ScheduledPerson } from "./assignment";

/** Those ticked, by id, as they were when last read. */
export type Selection = ReadonlyMap<string, ScheduledPerson>;

export const noSelection: Selection = new Map();

export function choosing(
  selection: Selection,
  changed: readonly { publicId: string }[] | readonly ScheduledPerson[],
  on: boolean,
): Selection {
  const next = new Map(selection);
  for (const person of changed) {
    if (!on) next.delete(person.publicId);
    else if ("today" in person) next.set(person.publicId, person);
  }
  return next;
}
