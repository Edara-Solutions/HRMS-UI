import { type CSSProperties, type RefObject, useEffect, useLayoutEffect, useState } from "react";

/** The least space between the two blocks of a split day that still reads as a break. */
const GAP = 3;
/** The smallest a time is drawn. */
const SMALLEST = 9;

/** A line whose drawn width depends on the font alone, so that a change of font is noticed. */
export function FontProbe({ ref }: { ref: RefObject<HTMLSpanElement | null> }) {
  return (
    <span
      ref={ref}
      aria-hidden="true"
      className="pointer-events-none invisible fixed start-0 top-0 w-max whitespace-nowrap"
    >
      mmmmmmmmmm
    </span>
  );
}

/**
 * Changes whenever the room may have: another width of `container`, or another font. A height is not
 * heard, so that what is placed inside may change it.
 */
export function useRoom(
  container: RefObject<HTMLElement | null>,
  probe: RefObject<HTMLElement | null>,
) {
  const [room, setRoom] = useState(0);
  useEffect(() => {
    if (typeof ResizeObserver === "undefined") return;
    const widths = new WeakMap<Element, number>();
    const resized = new ResizeObserver((entries) => {
      let changed = false;
      for (const { target, contentRect } of entries) {
        changed ||= widths.get(target) !== contentRect.width;
        widths.set(target, contentRect.width);
      }
      if (changed) setRoom((count) => count + 1);
    });
    if (container.current) resized.observe(container.current);
    if (probe.current) resized.observe(probe.current);
    return () => resized.disconnect();
  }, [container, probe]);
  return room;
}

const tooWide = (element: Element) => element.scrollWidth > element.clientWidth;

/** Whether a block is taller than its time on the scale, which its words have made it. */
function grown(block: HTMLElement, column: Element) {
  const share = Number.parseFloat(block.parentElement?.style.minHeight ?? "");
  return block.offsetHeight > (share / 100) * column.clientHeight + 1;
}

/** What of a day's column must be given up next for all of it to be seen. */
function toGiveUp(column: HTMLElement, marks: Readonly<Record<string, true>>) {
  // Nothing is measured where nothing is laid out.
  if (!column.clientHeight) return [];
  const date = column.dataset.column ?? "";
  const blocks = [...column.querySelectorAll<HTMLElement>("[data-block]")];
  // First the words of each block that has no room for them.
  const wordy = blocks.flatMap((block, index) => {
    const key = `${date}/${index}`;
    const full = grown(block, column) || [...block.querySelectorAll("[data-words]")].some(tooWide);
    return !marks[key] && full ? [key] : [];
  });
  if (wordy.length) return wordy;
  const foot = column.getBoundingClientRect().bottom;
  const out = blocks.some((block, index) => {
    const { bottom } = block.getBoundingClientRect();
    const next = blocks[index + 1]?.getBoundingClientRect().top;
    return bottom > foot + 0.5 || (next !== undefined && bottom + GAP > next);
  });
  if (!out) return [];
  // Then the words of the whole day, and at last the break between the two blocks of a split day.
  const bare = blocks.map((_, index) => `${date}/${index}`).filter((key) => !marks[key]);
  return bare.length ? bare : blocks.length > 1 && !marks[date] ? [date] : [];
}

interface Measured {
  key: string;
  /** The size every time is drawn at, once one did not fit its column at the full size. */
  time?: number;
  /** `date/index` for a block without its words, `date` for a split day drawn as one block. */
  marks: Record<string, true>;
}

/**
 * How much a week's calendar has room for, found by looking at it, since text takes the room its
 * font gives it. Everything is tried whole first: then smaller times, then fewer words, then one
 * block for a split day.
 */
export function useMeasuredRoom(
  calendar: RefObject<HTMLElement | null>,
  probe: RefObject<HTMLElement | null>,
  content: string,
) {
  const key = `${useRoom(calendar, probe)} ${content}`;
  const [measured, setMeasured] = useState<Measured>({ key, marks: {} });
  const { time, marks }: Measured = measured.key === key ? measured : { key, marks: {} };
  useLayoutEffect(() => {
    const times = [...(calendar.current?.querySelectorAll("[data-time]") ?? [])];
    const wide = times.find(tooWide);
    // Stepped down from the size last set, so that the steps end even where the browser draws the
    // text no smaller than a smallest font size of its own.
    const size = wide ? (time ?? Number.parseFloat(getComputedStyle(wide).fontSize)) : 0;
    if (size > SMALLEST) {
      setMeasured({ key, time: Math.max(SMALLEST, size - 0.5), marks: {} });
      return;
    }
    const columns = calendar.current?.querySelectorAll<HTMLElement>("[data-column]") ?? [];
    const more = [...columns].flatMap((column) => toGiveUp(column, marks));
    if (more.length)
      setMeasured({
        key,
        time,
        marks: { ...marks, ...Object.fromEntries(more.map((mark) => [mark, true])) },
      });
  });
  const style: (CSSProperties & Record<`--${string}`, string>) | undefined =
    time === undefined ? undefined : { "--time": `${time}px` };
  return { style, marks };
}
