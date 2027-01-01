import { useCallback, useSyncExternalStore } from "react";

/** Whether the screen is at least this many pixels wide. */
function useAtLeast(pixels: number) {
  const query = `(min-width: ${pixels}px)`;
  const subscribe = useCallback(
    (changed: () => void) => {
      const media = window.matchMedia?.(query);
      media?.addEventListener("change", changed);
      return () => media?.removeEventListener("change", changed);
    },
    [query],
  );
  return useSyncExternalStore(subscribe, () => window.matchMedia?.(query).matches === true);
}

/** Whether the screen sets what is coming beside the chosen day. */
export const useWide = () => useAtLeast(1024);

/** Whether the calendar has its computer height. */
export const useDesk = () => useAtLeast(768);
