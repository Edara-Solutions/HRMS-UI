import { X } from "lucide-react";
import {
  type CSSProperties,
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
  useEffect,
  useLayoutEffect,
  useRef,
  useSyncExternalStore,
} from "react";

import { cn } from "@/shared/lib/cn";
import { Button } from "@/shared/ui/button";

/** Below this width the panel covers the page. */
export const COVERS_PAGE = "(max-width: 1023px)";

/** Whether the screen matches the query. */
export function useMedia(query: string) {
  return useSyncExternalStore(
    (changed) => {
      const media = window.matchMedia?.(query);
      media?.addEventListener("change", changed);
      return () => media?.removeEventListener("change", changed);
    },
    () => window.matchMedia?.(query).matches ?? false,
  );
}

export const useCoversPage = () => useMedia(COVERS_PAGE);

const TABBABLE =
  'a[href], button:not([disabled]), input:not([disabled]), summary, [tabindex]:not([tabindex="-1"])';

/** Keeps Tab inside a panel that covers the page. */
function keepTabInside(event: KeyboardEvent<HTMLElement>) {
  if (event.key !== "Tab" || !window.matchMedia?.(COVERS_PAGE).matches) return;
  const items = event.currentTarget.querySelectorAll<HTMLElement>(TABBABLE);
  const edge = event.shiftKey ? items[0] : items[items.length - 1];
  const other = event.shiftKey ? items[items.length - 1] : items[0];
  if (document.activeElement === edge) {
    event.preventDefault();
    other?.focus();
  }
}

/** Where a floating panel goes, within the nearest positioned box. */
export interface PanelPlace {
  /** Just under what it was opened from. */
  top: number;
  /** Just over it, for a panel that does not fit under. */
  above: number;
  start: number;
}

/** Keeps a floating panel whole inside the window, also as it grows and as the page scrolls. */
function useInWindow(ref: RefObject<HTMLElement | null>, at: PanelPlace | undefined) {
  useLayoutEffect(() => {
    const panel = ref.current;
    if (!panel || !at) return;
    function place() {
      // None while the panel covers a narrow page.
      const box = panel?.offsetParent?.getBoundingClientRect();
      if (!panel || !box || !at) return;
      // The page scrolls under the header, which would hide whatever went above it.
      const area = panel.closest("main")?.getBoundingClientRect();
      const first = Math.max(0, area?.top ?? 0) + 8;
      const last = Math.min(window.innerHeight, area?.bottom || window.innerHeight) - 8;
      // What does not fit between the two scrolls inside the panel.
      panel.style.setProperty("--panel-room", `${last - first}px`);
      const height = panel.offsetHeight;
      const under = box.top + at.top;
      const wanted = under + height <= last ? under : box.top + at.above - height;
      const top = Math.max(first, Math.min(wanted, last - height));
      panel.style.setProperty("--panel-top", `${top - box.top}px`);
    }
    place();
    if (typeof ResizeObserver === "undefined") return;
    const grown = new ResizeObserver(place);
    grown.observe(panel);
    window.addEventListener("resize", place);
    // A scroll does not bubble, so it is caught on its way down.
    window.addEventListener("scroll", place, true);
    return () => {
      grown.disconnect();
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [ref, at]);
}

/**
 * Keeps what the focus scrolls to clear of the bars that stay at the panel's ends, which mark
 * themselves with `data-bar`. Their height depends on their words and the font.
 */
function useClearOfBars(ref: RefObject<HTMLElement | null>) {
  useLayoutEffect(() => {
    const panel = ref.current;
    if (!panel) return;
    const bars = [...panel.querySelectorAll<HTMLElement>("[data-bar]")];
    function clear() {
      for (const bar of bars) {
        const end = bar.dataset.bar === "top" ? "scrollPaddingTop" : "scrollPaddingBottom";
        if (panel) panel.style[end] = `${bar.offsetHeight + 4}px`;
      }
    }
    clear();
    if (typeof ResizeObserver === "undefined") return;
    const resized = new ResizeObserver(clear);
    for (const bar of bars) resized.observe(bar);
    return () => resized.disconnect();
  });
}

interface SidePanelProps {
  closeLabel: string;
  /** On a computer, float there within the nearest positioned box, over the page. */
  at?: PanelPlace;
  /** On a phone, rise from the bottom as high as the content, instead of the whole screen. */
  sheet?: boolean;
  title: string;
  saving: boolean;
  onClose: () => void;
  children: ReactNode;
}

/** The panel beside the list on a desktop, and the whole screen on a phone. */
export function SidePanel({
  title,
  saving,
  closeLabel,
  at,
  sheet,
  onClose,
  children,
}: SidePanelProps) {
  const ref = useRef<HTMLElement>(null);
  useInWindow(ref, at);
  useClearOfBars(ref);
  useEffect(() => {
    ref.current?.focus({ preventScroll: true });
  }, []);
  // A window narrowed beside the panel makes the list inert, and focus left there would be lost.
  const coversPage = useCoversPage();
  useEffect(() => {
    if (coversPage && !ref.current?.contains(document.activeElement))
      ref.current?.focus({ preventScroll: true });
  }, [coversPage]);

  function keys(event: KeyboardEvent<HTMLElement>) {
    // A date picker is drawn outside the panel and closes itself.
    const inside = event.target instanceof Node && event.currentTarget.contains(event.target);
    if (!inside || event.defaultPrevented) return;
    if (event.key === "Escape") onClose();
    else keepTabInside(event);
  }

  const placed: (CSSProperties & Record<`--${string}`, string>) | undefined = at && {
    "--panel-top": `${at.top}px`,
    "--panel-start": `${at.start}px`,
  };

  return (
    <aside
      ref={ref}
      tabIndex={-1}
      aria-label={title}
      onKeyDown={keys}
      style={placed}
      className={cn(
        "space-y-4 bg-[var(--color-surface)] p-4 outline-none transition-[opacity,translate] duration-[var(--motion-base)] ease-[var(--motion-easing)] max-lg:fixed max-lg:inset-x-0 max-lg:bottom-0 max-lg:z-40 max-lg:overflow-y-auto max-lg:overscroll-contain motion-safe:starting:translate-y-1 motion-safe:starting:opacity-0 lg:rounded-[var(--radius-lg)] lg:border lg:border-[var(--color-border)]",
        sheet
          ? // Leaves the header of the page in sight above it.
            "max-lg:max-h-[calc(100dvh-3.5rem)] max-lg:rounded-t-[var(--radius-lg)] max-lg:shadow-[0_0_0_100dvmax_rgb(0_0_0/0.4)]"
          : "max-lg:top-0",
        at
          ? "lg:max-h-[var(--panel-room,calc(100dvh-5rem))] lg:overflow-y-auto lg:overscroll-contain lg:absolute lg:top-[var(--panel-top)] lg:start-[var(--panel-start)] lg:z-30 lg:w-[22rem] lg:shadow-xl"
          : "lg:sticky lg:top-4 lg:max-h-[calc(100dvh-7rem)] lg:self-start lg:overflow-y-auto",
      )}
    >
      {/* The title and Close stay in sight while what is under them scrolls. */}
      <div
        data-bar="top"
        className="sticky -top-4 z-10 -mt-4 flex items-start justify-between gap-2 bg-[var(--color-surface)] pt-4"
      >
        <h2 className="min-w-0 break-words text-base font-semibold">{title}</h2>
        <Button
          intent="toggle"
          iconOnly
          aria-label={closeLabel}
          disabled={saving}
          onClick={onClose}
        >
          <X aria-hidden="true" size={16} />
        </Button>
      </div>
      {children}
    </aside>
  );
}
