import { useCallback, useEffect, useState } from "react";

import { todayCalendarDate } from "@/shared/lib/format-date";

const CHECK_EVERY = 60_000;

/** The Company's day, followed while the page stays open. `refresh` reads it at once. */
export function useCompanyToday(timeZone: string | undefined) {
  const today = todayCalendarDate(timeZone);
  // Only there to draw the page again when the day turns.
  const [, setSeen] = useState(today);
  const refresh = useCallback(() => {
    const now = todayCalendarDate(timeZone);
    setSeen(now);
    return now;
  }, [timeZone]);
  useEffect(() => {
    const timer = setInterval(refresh, CHECK_EVERY);
    return () => clearInterval(timer);
  }, [refresh]);
  return { today, refresh };
}
