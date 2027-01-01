import { z } from "zod";

const date = z.string().date().optional().catch(undefined);

/** The week and day on screen, so a link opens a day. */
export const myScheduleSearchSchema = z.object({
  from: date,
  day: date,
  /** A year whose first Holiday to open, for a notice about a year of them. */
  holidaysOf: z.coerce.number().int().min(1970).max(9998).optional().catch(undefined),
});

export type MyScheduleSearch = z.infer<typeof myScheduleSearchSchema>;
