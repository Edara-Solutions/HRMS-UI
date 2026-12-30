import { useSyncExternalStore } from "react";

/** Below this width the panel covers the page. */
export const COVERS_PAGE = "(max-width: 1023px)";

function useMedia(query: string) {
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

export const usePhone = () => useMedia("(max-width: 767px)");
