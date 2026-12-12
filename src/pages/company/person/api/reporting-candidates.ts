import { queryOptions } from "@tanstack/react-query";
import {
  companyQueryKey,
  companyPeopleOperations as operations,
  requestCompanyOperation,
} from "@/shared/api";

/** Statuses of someone who works for the Company now; only they can be named Manager or HR. */
const currentStatuses: readonly string[] = ["ONBOARDING", "PROBATION", "ACTIVE", "SUSPENDED"];

/** How many pages of 100 the picker reads before it stops: a Company of up to 1,000 people. */
const pageLimit = 10;

export interface ReportingCandidate {
  publicId: string;
  name: string;
}

/** The Company's current employees, by name, as candidates for Manager or HR. */
export const reportingCandidatesQuery = (userPublicId: string) =>
  queryOptions({
    queryKey: companyQueryKey(userPublicId, operations.users, "reporting-candidates"),
    queryFn: async ({ signal }) => {
      const candidates: ReportingCandidate[] = [];
      for (let page = 1; page <= pageLimit; page += 1) {
        const result = await requestCompanyOperation(
          operations.users,
          { query: { page, pageSize: 100, sort: "nameAsc" } },
          signal,
        );
        for (const person of result.items)
          if (currentStatuses.includes(person.status))
            candidates.push({
              publicId: person.publicId,
              name: `${person.firstName} ${person.lastName}`,
            });
        if (page >= result.meta.totalPages) break;
      }
      return candidates;
    },
  });
