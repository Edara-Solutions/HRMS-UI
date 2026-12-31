/** The calendar day an element is in, if it is in one. */
export const cellOf = (target: EventTarget | Element | null) =>
  target instanceof Element ? target.closest<HTMLElement>("[data-date]") : null;

export const dateOf = (target: EventTarget | Element | null): string | undefined =>
  cellOf(target)?.dataset.date;
