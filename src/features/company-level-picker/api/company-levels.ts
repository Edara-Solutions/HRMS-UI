import { companyOrganizationOperations as operations, companyReadQuery } from "@/shared/api";

export const companyLevelsQuery = (userPublicId: string) =>
  companyReadQuery(userPublicId, operations.listLevels);
