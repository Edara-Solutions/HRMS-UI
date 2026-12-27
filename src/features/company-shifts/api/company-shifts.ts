import { companyOrganizationOperations as operations, companyReadQuery } from "@/shared/api";

/** The Company's Shifts, read by the Shifts pages and counted on the setup checklist. */
export const companyShiftsQuery = (userPublicId: string) =>
  companyReadQuery(userPublicId, operations.listShifts);
