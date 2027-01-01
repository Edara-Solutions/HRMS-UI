import { z } from "zod";

import { tablePageSizeSchema } from "@/shared/config";
import { scheduleDate } from "@/widgets/schedule-day";

export const teamScheduleSearchSchema = z.object({
  from: scheduleDate,
  /** The day a phone lists. */
  day: scheduleDate,
  page: z.coerce.number().int().min(1).optional().catch(undefined),
  pageSize: tablePageSizeSchema.optional().catch(undefined),
});

export type TeamScheduleSearch = z.infer<typeof teamScheduleSearchSchema>;
