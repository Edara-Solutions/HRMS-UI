import { type RefObject, useEffect, useLayoutEffect, useRef } from "react";

import { cssMilliseconds } from "../model/level-drag";
import {
  clearDragStyles,
  prefersReducedMotion,
  shownRows,
  topInList,
  translatedBy,
  unlift,
} from "./level-rows";

/** The motion tokens as the Web Animations API takes them. */
function motion(row: HTMLElement): KeyframeAnimationOptions {
  const style = getComputedStyle(row);
  return {
    duration: cssMilliseconds(style.getPropertyValue("--motion-base")) ?? 180,
    easing: style.getPropertyValue("--motion-easing").trim() || "ease",
  };
}

interface Seen {
  tops: ReadonlyMap<string, number>;
  /** The row that was carried, which stays above the others until it lands. */
  lifted?: string;
}

/**
 * Slides every row from where it was seen to where it now is, whatever reordered the list: a drop,
 * an abandoned drag, a button, a rollback or a colleague's change. Adding and removing rows do not
 * slide.
 */
export function useRowSettle(
  root: RefObject<HTMLElement | null>,
  order: string,
  dragging: boolean,
) {
  const places = useRef(new Map<string, number>());
  const running = useRef(new Map<HTMLElement, Animation>());
  const seen = useRef<Seen | null>(null);
  const previous = useRef({ order, dragging });

  function stop(row: HTMLElement) {
    running.current.get(row)?.cancel();
    running.current.delete(row);
  }

  function settle() {
    const rows = shownRows(root.current);
    // Rows recorded just before the change outlast a resize, which forgets the stored places.
    const known = seen.current?.tops ?? places.current;
    const sameRows = rows.length === known.size && rows.every((row) => known.has(row.publicId));
    const reduced = rows.length > 0 && prefersReducedMotion();
    const next = new Map<string, number>();
    for (const { publicId, element } of rows) {
      const before =
        seen.current?.tops.get(publicId) ??
        (places.current.get(publicId) ?? 0) + translatedBy(element);
      stop(element);
      element.style.transform = "";
      element.style.transition = "";
      const now = topInList(element);
      next.set(publicId, now);
      const lifted = seen.current?.lifted === publicId;
      if (!sameRows || reduced || Math.abs(before - now) < 0.5) {
        unlift(element);
        continue;
      }
      const animation = element.animate(
        [{ transform: `translateY(${before - now}px)` }, { transform: "translateY(0)" }],
        motion(element),
      );
      running.current.set(element, animation);
      if (lifted) animation.onfinish = () => unlift(element);
      else unlift(element);
    }
    places.current = next;
  }

  useLayoutEffect(() => {
    const changed = previous.current.order !== order || (previous.current.dragging && !dragging);
    previous.current = { order, dragging };
    if (changed) {
      settle();
      seen.current = null;
      return;
    }
    places.current = new Map(
      shownRows(root.current).map(({ publicId, element }) => [
        publicId,
        topInList(element) - translatedBy(element),
      ]),
    );
  });

  // A resize moves rows without a render.
  useEffect(() => {
    const forget = () => places.current.clear();
    window.addEventListener("resize", forget);
    return () => window.removeEventListener("resize", forget);
  }, []);

  return {
    /** Records where the rows are seen now, ahead of a change that moves them. */
    capture(lifted?: string) {
      const rows = shownRows(root.current);
      seen.current = {
        tops: new Map(rows.map(({ publicId, element }) => [publicId, topInList(element)])),
        // A drop records the rows twice before they move; the first names the carried one.
        lifted: lifted ?? seen.current?.lifted,
      };
    },
    /** Ends any slide, so rows can be measured where they belong. */
    rest() {
      for (const { element } of shownRows(root.current)) {
        stop(element);
        clearDragStyles(element);
      }
    },
  };
}
