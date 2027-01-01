import { z } from "zod";

import { addDays } from "@/shared/lib/date-edge";

import { type Weeks, weekStart } from "./board-layout";

export const peoplePageSize = 25;
/** The board draws a long page, as far as one request gives. */
export const boardPageSize = 200;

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
  view: z.literal("board").optional().catch(undefined),
  /** Someone whose history is opened on arrival, to correct it. */
  history: publicId,
  /** Four weeks when left out. */
  weeks: z.coerce.number().pipe(z.literal(2)).optional().catch(undefined),
  /** A day in the first week of the board; today's when left out. */
  start: z.string().date().optional().catch(undefined),
});

export type ShiftAssignmentsSearch = z.infer<typeof shiftAssignmentsSearchSchema>;

export const isFiltered = ({ q, branch, department, shift, only }: ShiftAssignmentsSearch) =>
  Boolean(q || branch || department || shift || only);

export const boardWeeks = ({ weeks }: ShiftAssignmentsSearch): Weeks => weeks ?? 4;

/** What is asked for: what each person works on the Company's day, under the filters. */
export function peopleQuery(search: ShiftAssignmentsSearch, today: string) {
  const board = search.view === "board";
  const from = board ? weekStart(search.start ?? today) : today;
  return {
    from,
    to: board ? addDays(from, boardWeeks(search) * 7 - 1) : today,
    search: search.q || undefined,
    branchPublicId: search.branch,
    departmentPublicId: search.department,
    shiftPublicId: search.shift,
    only: search.only,
    page: search.page ?? 1,
    pageSize: board ? boardPageSize : peoplePageSize,
  };
}
