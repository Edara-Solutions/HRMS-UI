import { companyReadQuery, companyOrganizationOperations as operations } from "@/shared/api";

export const companyJobsQuery = (userPublicId: string) =>
  companyReadQuery(userPublicId, operations.listJobs);
