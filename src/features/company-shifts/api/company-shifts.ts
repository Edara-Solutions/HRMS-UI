import { queryOptions } from "@tanstack/react-query";

import {
  companyOrganizationOperations as operations,
  companyQueryKey,
  companyReadQuery,
  requestCompanyOperation,
} from "@/shared/api";

/** The Company's Shifts, read by the Shifts pages and counted on the setup checklist. */
export const companyShiftsQuery = (userPublicId: string) =>
  companyReadQuery(userPublicId, operations.listShifts);

/** One Shift's hours over time. */
export function shiftHoursQuery(userPublicId: string, shiftPublicId: string) {
  return queryOptions({
    queryKey: companyQueryKey(userPublicId, operations.shiftHours, shiftPublicId),
    queryFn: ({ signal }) => readShiftHours(shiftPublicId, signal),
  });
}

export const readShiftHours = (shiftPublicId: string, signal?: AbortSignal) =>
  requestCompanyOperation(operations.shiftHours, { params: { shiftPublicId } }, signal);
