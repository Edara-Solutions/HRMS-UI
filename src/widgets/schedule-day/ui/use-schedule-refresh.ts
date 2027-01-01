import { useEffect, useRef, useState } from "react";

import { useUnreadNotificationCount } from "@/features/notification";

/** Reads the schedule again when a new notice lands, since a notice is how a change arrives. */
export function useRefreshOnNotice(refetch: () => void) {
  const { data: unread } = useUnreadNotificationCount();
  const seen = useRef(unread);
  useEffect(() => {
    if (seen.current !== undefined && unread !== undefined && unread > seen.current) refetch();
    seen.current = unread;
  }, [unread, refetch]);
}

/** The present, read again every minute. */
export function useMinuteClock() {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(timer);
  }, []);
  return now;
}
