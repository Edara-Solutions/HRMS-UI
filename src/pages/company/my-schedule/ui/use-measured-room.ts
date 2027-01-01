import { type RefObject, useEffect, useLayoutEffect, useState } from "react";

/** The least space between the two blocks of a split day that still reads as a break. */
const GAP = 3;

/** Whether a day's column shows less than it holds: a word too wide, or a block out of place. */
function overflows(column: Element) {
  // Nothing is measured where nothing is laid out.
  if (!column.clientHeight) return false;
  const foot = column.getBoundingClientRect().bottom;
  const blocks = [...column.querySelectorAll("[data-block]")];
  const tooWide = [...column.querySelectorAll("[data-block], [data-words]")].some(
    (element) => element.scrollWidth > element.clientWidth + 1,
  );
  return (
    tooWide ||
    blocks.some((block, index) => {
      const { bottom } = block.getBoundingClientRect();
      const next = blocks[index + 1]?.getBoundingClientRect().top;
      return bottom > foot + 0.5 || (next !== undefined && bottom + GAP > next);
    })
  );
}

/** Changes whenever the room may have: the calendar's width, or a font that arrives late. */
function useRoom(calendar: RefObject<HTMLElement | null>) {
  const [room, setRoom] = useState(0);
  useEffect(() => {
    const changed = () => setRoom((count) => count + 1);
    const resized =
      typeof ResizeObserver === "undefined" ? null : new ResizeObserver(() => changed());
    if (calendar.current) resized?.observe(calendar.current);
    document.fonts?.addEventListener("loadingdone", changed);
    return () => {
      resized?.disconnect();
      document.fonts?.removeEventListener("loadingdone", changed);
    };
  }, [calendar]);
  return room;
}

/**
 * How much less each day's column must say than was counted on, found by looking at it: text takes
 * the room its font gives it. 1 leaves the words out, 2 also joins a split day into one block.
 */
export function useMeasuredRoom(calendar: RefObject<HTMLElement | null>, content: string) {
  const key = `${useRoom(calendar)} ${content}`;
  const [measured, setMeasured] = useState<{ key: string; levels: Record<string, number> }>({
    key,
    levels: {},
  });
  const levels = measured.key === key ? measured.levels : {};
  useLayoutEffect(() => {
    const more: Record<string, number> = {};
    for (const column of calendar.current?.querySelectorAll<HTMLElement>("[data-column]") ?? []) {
      const date = column.dataset.column ?? "";
      const level = levels[date] ?? 0;
      if (level < 2 && overflows(column)) more[date] = level + 1;
    }
    if (Object.keys(more).length) setMeasured({ key, levels: { ...levels, ...more } });
  });
  return levels;
}
