import { z } from "zod";

import { scheduleDate } from "@/widgets/schedule-day";

/** The week and day on screen, so a link opens a day. */
export const myScheduleSearchSchema = z.object({
  from: scheduleDate,
  day: scheduleDate,
  /** A year whose first Holiday to open, for a notice about a year of them. */
  holidaysOf: z.coerce.number().int().min(1970).max(9998).optional().catch(undefined),
});

export type MyScheduleSearch = z.infer<typeof myScheduleSearchSchema>;
