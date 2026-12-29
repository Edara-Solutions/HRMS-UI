import { useRef } from "react";

/**
 * Sends a mutation once at a time. It reads as pending only from the next render on, so a second
 * press in the same moment would send it again.
 */
export function useSendOnce<Variables>(mutateAsync: (variables: Variables) => Promise<unknown>) {
  const underWay = useRef(false);
  return {
    sending: () => underWay.current,
    send(variables: Variables) {
      if (underWay.current) {
        return;
      }
      underWay.current = true;
      void mutateAsync(variables)
        // The mutation holds the failure, and the form says it from there.
        .catch(() => {})
        .finally(() => {
          underWay.current = false;
        });
    },
  };
}
