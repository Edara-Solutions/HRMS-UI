import { useSyncExternalStore } from "react";

/** Below this width the panel covers the page. */
export const COVERS_PAGE = "(max-width: 1023px)";

function subscribe(changed: () => void) {
  const media = window.matchMedia?.(COVERS_PAGE);
  media?.addEventListener("change", changed);
  return () => media?.removeEventListener("change", changed);
}

export const useCoversPage = () =>
  useSyncExternalStore(subscribe, () => window.matchMedia?.(COVERS_PAGE).matches ?? false);
