import { useEffect, useEffectEvent, useState } from "react";

import { dateOf } from "./day-cell";

interface DayDragHandlers<T> {
  /** The mouse is over another day. */
  move: (drag: T, date: string) => void;
  /** Let go; `moved` says whether it ever left the day held. */
  release: (drag: T, moved: boolean) => void;
  /** Escape. */
  giveUp: (drag: T) => void;
}

/** A mouse drag that starts on a calendar day and follows it from day to day. */
export function useDayDrag<T extends { held: string }>({
  move,
  release,
  giveUp,
}: DayDragHandlers<T>) {
  const [drag, start] = useState<T | null>(null);
  const held = drag?.held;

  const onMove = useEffectEvent((date: string) => {
    if (drag) move(drag, date);
  });
  const onRelease = useEffectEvent((moved: boolean) => {
    if (drag) release(drag, moved);
    start(null);
  });
  const onGiveUp = useEffectEvent(() => {
    if (drag) giveUp(drag);
    start(null);
  });

  useEffect(() => {
    if (held === undefined) return;
    // The held day is where it starts, so stirring within it moves nothing.
    let over: string = held;
    let moved = false;
    const pointerMove = (event: globalThis.PointerEvent) => {
      // The release can be lost, as when a menu takes it.
      if (event.buttons === 0) {
        start(null);
        return;
      }
      const date = dateOf(document.elementFromPoint(event.clientX, event.clientY));
      if (date && date !== over) onMove(date);
      over = date ?? over;
      moved ||= date !== undefined && date !== held;
    };
    const drop = () => onRelease(moved);
    const abandon = () => start(null);
    const key = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      onGiveUp();
    };
    document.addEventListener("pointermove", pointerMove);
    document.addEventListener("pointerup", drop);
    document.addEventListener("pointercancel", abandon);
    document.addEventListener("keydown", key, true);
    return () => {
      document.removeEventListener("pointermove", pointerMove);
      document.removeEventListener("pointerup", drop);
      document.removeEventListener("pointercancel", abandon);
      document.removeEventListener("keydown", key, true);
    };
  }, [held]);

  return { drag, start };
}
