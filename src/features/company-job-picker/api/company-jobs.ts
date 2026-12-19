import { companyOrganizationOperations as operations, companyReadQuery } from "@/shared/api";

export const companyJobsQuery = (userPublicId: string) =>
  companyReadQuery(userPublicId, operations.listJobs);
