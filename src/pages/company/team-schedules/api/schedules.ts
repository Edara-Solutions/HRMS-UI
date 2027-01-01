import { keepPreviousData, queryOptions } from "@tanstack/react-query";

import {
  companyQueryKey,
  companyScheduleOperations as operations,
  type OperationInput,
  requestCompanyOperation,
} from "@/shared/api";

export type SchedulesRead = OperationInput<typeof operations.everyoneSchedules>["query"] & {
  page: number;
};

export const schedulesRoot = (identity: string) =>
  companyQueryKey(identity, operations.everyoneSchedules);

export const schedulesQuery = (identity: string, read: SchedulesRead) =>
  queryOptions({
    queryKey: companyQueryKey(identity, operations.everyoneSchedules, JSON.stringify(read)),
    queryFn: async ({ signal }) => {
      const page = (number: number) =>
        requestCompanyOperation(
          operations.everyoneSchedules,
          { query: { ...read, page: number } },
          signal,
        );
      const answer = await page(read.page);
      // A page past the last, as when people left, reads as the last one.
      const { totalPages } = answer.meta;
      return totalPages > 0 && read.page > totalPages ? page(totalPages) : answer;
    },
    placeholderData: keepPreviousData,
    // A schedule moves with changes made elsewhere.
    staleTime: 0,
    refetchOnWindowFocus: true,
  });
