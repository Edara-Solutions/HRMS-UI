import { z } from "zod";

import { tablePageSizeSchema } from "@/shared/config";
import { scheduleDate } from "@/widgets/schedule-day";

/** The router reads `?q=7` as a number. */
const searched = z
  .union([z.string(), z.number()])
  .transform((value) => String(value).replaceAll("\u0000", "").slice(0, 100));
const publicId = z.string().uuid().optional().catch(undefined);

export const employeeSchedulesSearchSchema = z.object({
  from: scheduleDate,
  /** The day a phone lists. */
  day: scheduleDate,
  page: z.coerce.number().int().min(1).optional().catch(undefined),
  pageSize: tablePageSizeSchema.optional().catch(undefined),
  q: searched.optional().catch(undefined),
  branch: publicId,
  department: publicId,
  only: z.enum(["no-schedule", "ends-soon"]).optional().catch(undefined),
});

export type EmployeeSchedulesSearch = z.infer<typeof employeeSchedulesSearchSchema>;

export const isFiltered = ({ q, branch, department, only }: EmployeeSchedulesSearch) =>
  Boolean(q || branch || department || only);

export const noFilters = {
  q: undefined,
  branch: undefined,
  department: undefined,
  only: undefined,
} as const;
