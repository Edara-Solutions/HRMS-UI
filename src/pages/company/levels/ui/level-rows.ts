/** Marks the row of a Level, in the table or on a phone card. */
export const levelRowProps = (publicId: string) => ({ "data-level-row": publicId });

export interface ShownRow {
  publicId: string;
  element: HTMLElement;
}

/** The rows on screen. The table and the cards are both rendered; a hidden row has no height. */
export function shownRows(root: HTMLElement | null): ShownRow[] {
  const markers = root?.querySelectorAll<HTMLElement>("[data-level-row]") ?? [];
  return [...markers].flatMap((marker) => {
    // A card moves with its wrapper, which draws the divider.
    const element = marker.closest("tr") ?? marker.closest("[data-level-card]")?.parentElement;
    const publicId = marker.dataset.levelRow;
    if (!element || !publicId || element.getBoundingClientRect().height === 0) return [];
    return [{ publicId, element }];
  });
}

/** Where a row is seen, counted from the top of its list, so scrolling does not change it. */
export function topInList(row: HTMLElement): number {
  return row.getBoundingClientRect().top - (row.parentElement?.getBoundingClientRect().top ?? 0);
}

/** How far a transform, transition or animation currently holds a row from its place. */
export function translatedBy(row: HTMLElement): number {
  const { transform } = getComputedStyle(row);
  return Number(/^matrix\((.+)\)$/.exec(transform)?.[1].split(",")[5] ?? 0);
}

export const prefersReducedMotion = () =>
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

const liftedStyle = {
  position: "relative",
  zIndex: "1",
  background: "var(--color-surface)",
  boxShadow: "var(--shadow-md)",
  outline: "1px solid var(--color-border)",
};

export function lift(row: HTMLElement) {
  Object.assign(row.style, liftedStyle);
}

/** Removes what a drag or a slide leaves on a row. */
export function clearDragStyles(row: HTMLElement) {
  row.style.transform = "";
  row.style.transition = "";
  unlift(row);
}

export function unlift(row: HTMLElement) {
  for (const property of Object.keys(liftedStyle))
    row.style.removeProperty(property.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`));
}
