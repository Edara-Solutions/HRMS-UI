import { z } from "zod";

export const peoplePageSize = 25;

export const quickFilters = ["no-schedule", "ends-soon"] as const;
export type QuickFilter = (typeof quickFilters)[number];

/** The router reads `?q=7` as a number. */
const searched = z
  .union([z.string(), z.number()])
  .transform((value) => String(value).replaceAll("\u0000", "").slice(0, 100));
const publicId = z.string().uuid().optional().catch(undefined);

export const shiftAssignmentsSearchSchema = z.object({
  q: searched.optional().catch(undefined),
  branch: publicId,
  department: publicId,
  shift: publicId,
  only: z.enum(quickFilters).optional().catch(undefined),
  page: z.coerce.number().int().min(2).optional().catch(undefined),
});

export type ShiftAssignmentsSearch = z.infer<typeof shiftAssignmentsSearchSchema>;

export const isFiltered = ({ q, branch, department, shift, only }: ShiftAssignmentsSearch) =>
  Boolean(q || branch || department || shift || only);

/** What is asked for: what each person works on the Company's day, under the filters. */
export function peopleQuery(search: ShiftAssignmentsSearch, today: string) {
  return {
    from: today,
    to: today,
    search: search.q || undefined,
    branchPublicId: search.branch,
    departmentPublicId: search.department,
    shiftPublicId: search.shift,
    only: search.only,
    page: search.page ?? 1,
    pageSize: peoplePageSize,
  };
}
