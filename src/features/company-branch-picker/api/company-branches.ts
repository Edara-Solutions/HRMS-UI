import { companyOrganizationOperations as operations, companyReadQuery } from "@/shared/api";

export const companyBranchesQuery = (userPublicId: string) =>
  companyReadQuery(userPublicId, operations.listBranches);
