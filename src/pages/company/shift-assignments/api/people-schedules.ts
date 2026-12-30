import { keepPreviousData, queryOptions } from "@tanstack/react-query";

import {
  companyPeopleOperations as operations,
  companyQueryKey,
  requestCompanyOperation,
} from "@/shared/api";

import type { ScheduledPerson } from "../model/assignment";
import { peopleQuery, type ShiftAssignmentsSearch } from "../model/page-search";

export function peopleSchedulesQuery(
  userPublicId: string,
  search: ShiftAssignmentsSearch,
  today: string,
) {
  const query = peopleQuery(search, today);
  return queryOptions({
    queryKey: companyQueryKey(userPublicId, operations.peopleSchedules, JSON.stringify(query)),
    queryFn: ({ signal }) => requestCompanyOperation(operations.peopleSchedules, { query }, signal),
    // Only the same identity's previous page may stay visible while the next one loads.
    placeholderData: keepPreviousData,
  });
}

/** Every list of this identity, to read again after an assignment. */
export const peopleSchedulesRoot = (userPublicId: string) =>
  companyQueryKey(userPublicId, operations.peopleSchedules);

/**
 * One person as they are now, found by code or name among current employees. `hasLeft` only when
 * every match was read and they are not among them.
 */
export async function readPerson({ publicId, employeeCode, name, today }: ScheduledPerson) {
  const query = peopleQuery({ q: (employeeCode ?? name).slice(0, 100) }, today);
  const { items, meta } = await requestCompanyOperation(operations.peopleSchedules, { query });
  const person = items.find((item) => item.publicId === publicId);
  return { person, hasLeft: !person && meta.totalPages <= 1 };
}
