import { X } from "lucide-react";
import {
  type CSSProperties,
  type KeyboardEvent,
  type ReactNode,
  useEffect,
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
  'button:not([disabled]), input:not([disabled]), summary, [tabindex]:not([tabindex="-1"])';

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

interface SidePanelProps {
  closeLabel: string;
  /** On a computer, float there within the nearest positioned box, over the page. */
  at?: { top: number; start: number };
  title: string;
  saving: boolean;
  onClose: () => void;
  children: ReactNode;
}

/** The panel beside the list on a desktop, and the whole screen on a phone. */
export function SidePanel({ title, saving, closeLabel, at, onClose, children }: SidePanelProps) {
  const ref = useRef<HTMLElement>(null);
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
        "space-y-4 bg-[var(--color-surface)] p-4 outline-none transition-[opacity,translate] duration-[var(--motion-base)] ease-[var(--motion-easing)] max-lg:fixed max-lg:inset-0 max-lg:z-40 max-lg:overflow-y-auto max-lg:overscroll-contain motion-safe:starting:translate-y-1 motion-safe:starting:opacity-0 lg:rounded-[var(--radius-lg)] lg:border lg:border-[var(--color-border)]",
        at
          ? "lg:absolute lg:top-[var(--panel-top)] lg:start-[var(--panel-start)] lg:z-30 lg:w-[22rem] lg:shadow-xl"
          : "lg:sticky lg:top-4 lg:max-h-[calc(100dvh-7rem)] lg:self-start lg:overflow-y-auto",
      )}
    >
      <div className="flex items-start justify-between gap-2">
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
