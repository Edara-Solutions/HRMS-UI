import { companyOrganizationOperations as operations, companyReadQuery } from "@/shared/api";

export const companyDepartmentsQuery = (userPublicId: string) =>
  companyReadQuery(userPublicId, operations.listDepartments);
