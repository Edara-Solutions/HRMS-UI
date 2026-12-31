/** Where the form sits above the calendar, not beside it. */
export const isStacked = () => window.matchMedia?.("(max-width: 1023px)").matches === true;

/** The calendar day an element is in, if it is in one. */
export const cellOf = (target: EventTarget | Element | null) =>
  target instanceof Element ? target.closest<HTMLElement>("[data-date]") : null;

export const dateOf = (target: EventTarget | Element | null): string | undefined =>
  cellOf(target)?.dataset.date;
