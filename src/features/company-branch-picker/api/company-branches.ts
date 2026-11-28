import { companyReadQuery, companyOrganizationOperations as operations } from "@/shared/api";

export const companyBranchesQuery = (userPublicId: string) =>
  companyReadQuery(userPublicId, operations.listBranches);
