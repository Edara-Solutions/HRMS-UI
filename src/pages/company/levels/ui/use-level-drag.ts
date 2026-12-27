import {
  type PointerEvent,
  type RefObject,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
} from "react";

import {
  asideOffsets,
  clampCarried,
  dragPosition,
  edgeScrollSpeed,
  type RowBox,
} from "../model/level-drag";
import type { LevelMove } from "../model/level-order";
import { clearDragStyles, lift, shownRows, topInList } from "./level-rows";
import { useRowSettle } from "./use-row-settle";

interface Carried extends LevelMove {
  from: number;
  pointerId: number;
  handle: HTMLElement;
  /** The order the rows were measured in; any other ends the drag. */
  order: string;
  rows: HTMLElement[];
  boxes: RowBox[];
  scroller: Element;
  /** From the top of the list to where the handle was pressed. */
  grab: number;
  clientY: number;
  pressedY: number;
  /**
   * Set once the pointer has been away from the edges or has moved towards one, so a row pressed
   * near an edge does not scroll while held still or carried away from it.
   */
  mayScroll: boolean;
  listWidth: number;
}

/** Pixels the pointer must travel towards an edge it was pressed near before it can scroll. */
const stillPress = 4;

/** Whether the rows are laid out as measured: a breakpoint or a refetch can change that. */
function asMeasured({ rows, boxes, from, listWidth }: Carried): boolean {
  const list = rows[from].parentElement;
  if (list?.getBoundingClientRect().width !== listWidth) return false;
  return rows.every(
    (row, index) => Math.abs(row.getBoundingClientRect().height - boxes[index].height) < 0.5,
  );
}

/** The nearest ancestor that scrolls up and down, else the page. */
function scrollerOf(element: Element): Element {
  for (let node = element.parentElement; node; node = node.parentElement)
    if (
      /auto|scroll/.test(getComputedStyle(node).overflowY) &&
      node.scrollHeight > node.clientHeight
    )
      return node;
  return document.documentElement;
}

function visibleArea(scroller: Element) {
  if (scroller === document.documentElement) return { top: 0, bottom: window.innerHeight };
  const { top, bottom } = scroller.getBoundingClientRect();
  return { top: Math.max(top, 0), bottom: Math.min(bottom, window.innerHeight) };
}

interface LevelDragOptions {
  root: RefObject<HTMLElement | null>;
  /** The Level ids in list order. */
  order: string;
  onDrop: (move: LevelMove) => void;
}

/**
 * Pointer (mouse, pen and touch) dragging from a Level's handle. The carried row follows the
 * pointer and the others stand aside, all by transforms: the list is not reordered until the drop,
 * so the pressed handle is never moved in the page. Escape puts the row back.
 */
export function useLevelDrag({ root, order, onDrop }: LevelDragOptions) {
  const [preview, setPreview] = useState<LevelMove | null>(null);
  // Rows are moved from here, not through React, so the pointer is followed without a render.
  const carried = useRef<Carried | null>(null);
  const dragging = preview !== null;
  const settle = useRowSettle(root, order, dragging);

  function end() {
    const active = carried.current;
    if (!active) return;
    settle.capture(active.levelPublicId);
    // A row no longer on screen has no slide to clear it.
    for (const row of active.rows)
      if (row.getBoundingClientRect().height === 0) clearDragStyles(row);
    carried.current = null;
    setPreview(null);
  }

  function place(active: Carried) {
    const { rows, boxes, from } = active;
    const listTop = rows[from].parentElement?.getBoundingClientRect().top ?? 0;
    const offset = clampCarried(boxes, from, active.clientY - listTop - active.grab);
    rows[from].style.transform = `translateY(${offset}px)`;
    const position = dragPosition(boxes, from, boxes[from].top + offset);
    if (position === active.position) return;
    active.position = position;
    for (const [index, aside] of asideOffsets(boxes, from, position).entries()) {
      if (index !== from) rows[index].style.transform = `translateY(${aside}px)`;
    }
    setPreview({ levelPublicId: active.levelPublicId, position });
  }

  const step = useEffectEvent((elapsed: number, rest: number) => {
    const active = carried.current;
    if (!active) return 0;
    if (!active.handle.isConnected || !asMeasured(active)) {
      end();
      return 0;
    }
    const wanted = edgeScrollSpeed(active.clientY, visibleArea(active.scroller));
    const travel = active.clientY - active.pressedY;
    active.mayScroll ||=
      wanted === 0 || (Math.abs(travel) > stillPress && Math.sign(travel) === Math.sign(wanted));
    const speed = active.mayScroll ? wanted : 0;
    // Whole pixels are scrolled and the rest carried over, as small steps may be dropped.
    const distance = rest + (speed * elapsed) / 1000;
    const whole = Math.trunc(distance);
    if (whole !== 0) active.scroller.scrollTop += whole;
    place(active);
    return distance - whole;
  });

  /** The drag this pointer carries, abandoned when its row has left the page. */
  const heldBy = useEffectEvent((event: globalThis.PointerEvent) => {
    const active = carried.current;
    if (active?.pointerId !== event.pointerId) return null;
    if (active.handle.isConnected) return active;
    end();
    return null;
  });

  const move = useEffectEvent((event: globalThis.PointerEvent) => {
    const active = heldBy(event);
    if (!active) return;
    // No button or contact means the release never arrived.
    if (event.buttons === 0) return end();
    active.clientY = event.clientY;
  });

  const release = useEffectEvent((event: globalThis.PointerEvent) => {
    const active = heldBy(event);
    if (!active) return;
    if (!asMeasured(active)) return end();
    active.clientY = event.clientY;
    place(active);
    const { levelPublicId, position, from } = active;
    end();
    if (position !== from + 1) onDrop({ levelPublicId, position });
  });

  const cancel = useEffectEvent((event: globalThis.PointerEvent) => {
    if (heldBy(event)) end();
  });

  const abandon = useEffectEvent(end);

  useLayoutEffect(() => {
    if (carried.current && carried.current.order !== order) abandon();
  }, [order]);

  useEffect(() => {
    if (!dragging) return;
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") abandon();
    };
    const blur = () => abandon();
    let last = performance.now();
    let rest = 0;
    let frame = requestAnimationFrame(function follow(time) {
      // A long pause must not turn into a jump.
      rest = step(Math.min(Math.max(time - last, 0), 32), rest);
      last = time;
      frame = requestAnimationFrame(follow);
    });
    // Holds the grabbing cursor everywhere and stops text being selected.
    document.documentElement.toggleAttribute("data-row-dragging", true);
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", release);
    window.addEventListener("pointercancel", cancel);
    window.addEventListener("keydown", escape);
    window.addEventListener("blur", blur);
    return () => {
      cancelAnimationFrame(frame);
      document.documentElement.toggleAttribute("data-row-dragging", false);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", release);
      window.removeEventListener("pointercancel", cancel);
      window.removeEventListener("keydown", escape);
      window.removeEventListener("blur", blur);
    };
  }, [dragging]);

  return {
    /** Where the carried row would land, or null. */
    preview,
    /** Call before reordering the list, so rows slide from where they are seen. */
    capture: () => settle.capture(),
    start(event: PointerEvent<HTMLElement>, levelPublicId: string) {
      if (event.button !== 0 || carried.current) return;
      // Stops the press from selecting text while the row is carried.
      event.preventDefault();
      const handle = event.currentTarget;
      handle.focus();
      settle.rest();
      const shown = shownRows(root.current);
      const from = shown.findIndex((row) => row.publicId === levelPublicId);
      if (from < 0) return;
      const rows = shown.map((row) => row.element);
      const list = rows[from].parentElement?.getBoundingClientRect();
      carried.current = {
        levelPublicId,
        position: from + 1,
        from,
        pointerId: event.pointerId,
        handle,
        order,
        rows,
        boxes: rows.map((row) => ({
          top: topInList(row),
          height: row.getBoundingClientRect().height,
        })),
        scroller: scrollerOf(rows[from]),
        grab: event.clientY - (list?.top ?? 0),
        clientY: event.clientY,
        pressedY: event.clientY,
        mayScroll: false,
        listWidth: list?.width ?? 0,
      };
      for (const [index, row] of rows.entries())
        if (index !== from)
          row.style.transition = "transform var(--motion-base) var(--motion-easing)";
      lift(rows[from]);
      setPreview({ levelPublicId, position: from + 1 });
    },
  };
}
