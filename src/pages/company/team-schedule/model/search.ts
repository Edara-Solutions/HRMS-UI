import { z } from "zod";

import { tablePageSizeSchema } from "@/shared/config";

const date = z.string().date().optional().catch(undefined);

export const teamScheduleSearchSchema = z.object({
  from: date,
  /** The day a phone lists. */
  day: date,
  page: z.coerce.number().int().min(1).optional().catch(undefined),
  pageSize: tablePageSizeSchema.optional().catch(undefined),
});

export type TeamScheduleSearch = z.infer<typeof teamScheduleSearchSchema>;
