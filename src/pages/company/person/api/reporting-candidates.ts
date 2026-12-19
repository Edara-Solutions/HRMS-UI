import { keepPreviousData, queryOptions } from "@tanstack/react-query";

import {
  companyPeopleOperations as operations,
  companyQueryKey,
  requestCompanyOperation,
} from "@/shared/api";

/** Statuses of someone who works for the Company now; only they can be named Manager or HR. */
const currentStatuses: readonly string[] = ["ONBOARDING", "PROBATION", "ACTIVE", "SUSPENDED"];

/** One page of matches: enough to choose from, and a narrower search finds anyone else. */
const matchesShown = 50;

export interface ReportingCandidate {
  publicId: string;
  name: string;
}

/**
 * Current employees whose name, email or employee code matches `search`, by name, as candidates
 * for Manager or HR. The server searches, so a Company of any size can be searched in full.
 */
export const reportingCandidatesQuery = (userPublicId: string, search: string) =>
  queryOptions({
    queryKey: companyQueryKey(userPublicId, operations.users, "reporting-candidates", search),
    queryFn: async ({ signal }): Promise<ReportingCandidate[]> => {
      const result = await requestCompanyOperation(
        operations.users,
        {
          query: { search: search || undefined, page: 1, pageSize: matchesShown, sort: "nameAsc" },
        },
        signal,
      );
      return result.items
        .filter((person) => currentStatuses.includes(person.status))
        .map((person) => ({
          publicId: person.publicId,
          name: `${person.firstName} ${person.lastName}`,
        }));
    },
    // The previous matches stay while the next search loads, so the list doesn't flash empty.
    placeholderData: keepPreviousData,
  });
