import { useSyncExternalStore } from "react";

const query = "(min-width: 1024px)";

function subscribe(changed: () => void) {
  const media = window.matchMedia?.(query);
  media?.addEventListener("change", changed);
  return () => media?.removeEventListener("change", changed);
}

const isWide = () => window.matchMedia?.(query).matches === true;

/** Whether the screen sets what is coming beside the chosen day. */
export const useWide = () => useSyncExternalStore(subscribe, isWide);
