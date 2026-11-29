import { companyReadQuery, companyOrganizationOperations as operations } from "@/shared/api";

export const companyDepartmentsQuery = (userPublicId: string) =>
  companyReadQuery(userPublicId, operations.listDepartments);
