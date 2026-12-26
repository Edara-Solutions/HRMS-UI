import { type PointerEvent, useEffect, useEffectEvent, useRef, useState } from "react";

import type { LevelMove } from "../model/level-order";

interface Drag extends LevelMove {
  from: number;
  pointerId: number;
  handle: HTMLElement;
}

/**
 * The position under the pointer: one past every other row whose middle it has passed. The table
 * and the phone cards are both rendered; the hidden one's rows have no height.
 */
function positionAt(clientY: number, levelPublicId: string) {
  const handles = document.querySelectorAll<HTMLElement>('[data-level-control="handle"]');
  let position = 1;
  for (const handle of handles) {
    if (handle.dataset.level === levelPublicId) continue;
    const row = handle.closest("tr, [data-level-card]")?.getBoundingClientRect();
    if (row && row.height > 0 && clientY > row.top + row.height / 2) position += 1;
  }
  return position;
}

/** Pointer (mouse, pen and touch) dragging from a Level's handle. Escape puts the row back. */
export function useLevelDrag(onDrop: (move: LevelMove) => void) {
  const [drag, setDrag] = useState<Drag | null>(null);
  // Updated by the handlers, so a release before the next render still sees the last move.
  const carried = useRef<Drag | null>(null);
  const drop = useEffectEvent(onDrop);
  const dragging = drag !== null;

  useEffect(() => {
    if (!dragging) return;
    const change = (next: Drag | null) => {
      carried.current = next;
      setDrag(next);
    };
    const abandon = () => change(null);
    /** The drag this pointer carries, abandoned when its row has left the page. */
    const heldBy = (event: globalThis.PointerEvent) => {
      const active = carried.current;
      if (active?.pointerId !== event.pointerId) return null;
      if (active.handle.isConnected) return active;
      abandon();
      return null;
    };
    const follow = (event: globalThis.PointerEvent) => {
      const active = heldBy(event);
      if (!active) return;
      // No button or contact means the release never arrived.
      if (event.buttons === 0) return abandon();
      const position = positionAt(event.clientY, active.levelPublicId);
      if (position !== active.position) change({ ...active, position });
    };
    const release = (event: globalThis.PointerEvent) => {
      const active = heldBy(event);
      if (!active) return;
      abandon();
      if (active.position !== active.from)
        drop({ levelPublicId: active.levelPublicId, position: active.position });
    };
    const cancel = (event: globalThis.PointerEvent) => {
      if (heldBy(event)) abandon();
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") abandon();
    };
    window.addEventListener("pointermove", follow);
    window.addEventListener("pointerup", release);
    window.addEventListener("pointercancel", cancel);
    window.addEventListener("keydown", escape);
    window.addEventListener("blur", abandon);
    return () => {
      window.removeEventListener("pointermove", follow);
      window.removeEventListener("pointerup", release);
      window.removeEventListener("pointercancel", cancel);
      window.removeEventListener("keydown", escape);
      window.removeEventListener("blur", abandon);
    };
  }, [dragging]);

  return {
    drag,
    start(event: PointerEvent<HTMLElement>, levelPublicId: string, position: number) {
      if (event.button !== 0) return;
      // Stops the press from selecting text while the row is carried.
      event.preventDefault();
      const handle = event.currentTarget;
      handle.focus();
      const { pointerId } = event;
      carried.current = { levelPublicId, position, from: position, pointerId, handle };
      setDrag(carried.current);
    },
  };
}
