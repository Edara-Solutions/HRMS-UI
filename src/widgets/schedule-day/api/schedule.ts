import { keepPreviousData, queryOptions } from "@tanstack/react-query";

import {
  companyQueryKey,
  companyScheduleOperations as operations,
  requestCompanyOperation,
} from "@/shared/api";

/** A schedule moves with changes made elsewhere, so what is kept is never taken as current. */
const live = { staleTime: 0, refetchOnWindowFocus: true } as const;

export function myScheduleQuery(userPublicId: string, from: string, to: string) {
  return queryOptions({
    ...live,
    queryKey: companyQueryKey(userPublicId, operations.mySchedule, from, to),
    queryFn: ({ signal }) =>
      requestCompanyOperation(operations.mySchedule, { query: { from, to } }, signal),
    placeholderData: keepPreviousData,
  });
}

interface TeamRange {
  from: string;
  to: string;
  page: number;
  pageSize: number;
}

export function teamScheduleQuery(userPublicId: string, range: TeamRange) {
  return queryOptions({
    ...live,
    queryKey: companyQueryKey(
      userPublicId,
      operations.teamSchedule,
      range.from,
      range.to,
      range.page,
      range.pageSize,
    ),
    queryFn: async ({ signal }) => {
      const read = (page: number) =>
        requestCompanyOperation(operations.teamSchedule, { query: { ...range, page } }, signal);
      const answer = await read(range.page);
      // A page past the last, as when the team grew smaller, reads as the last one.
      const { totalPages } = answer.meta;
      return totalPages > 0 && range.page > totalPages ? read(totalPages) : answer;
    },
    placeholderData: keepPreviousData,
  });
}

/** Whether anyone reports to the reader. A refusal only means there is nothing to offer. */
export function hasTeamQuery(userPublicId: string, today: string) {
  return queryOptions({
    queryKey: companyQueryKey(userPublicId, operations.teamSchedule, "has-team"),
    queryFn: async ({ signal }) => {
      const { meta } = await requestCompanyOperation(
        operations.teamSchedule,
        { query: { from: today, to: today, pageSize: 1 } },
        signal,
      );
      return meta.totalItems > 0;
    },
    retry: false,
  });
}
