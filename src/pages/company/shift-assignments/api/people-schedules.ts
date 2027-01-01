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

/**
 * Who a link names, looked for through everyone its words find: the list shows one page, and more
 * than a page may share a name.
 */
export const namedPersonQuery = (
  userPublicId: string,
  publicId: string,
  q: string | undefined,
  today: string,
) =>
  queryOptions({
    queryKey: companyQueryKey(userPublicId, operations.peopleSchedules, "named", publicId, q ?? ""),
    queryFn: async () => {
      const found = await readEveryone({ q }, today);
      return found.find((person) => person.publicId === publicId) ?? null;
    },
    gcTime: 0,
  });

/** Everyone the filters match, not only the page. */
export async function readEveryone(search: ShiftAssignmentsSearch, today: string) {
  const query = { ...peopleQuery(search, today), pageSize: 200 };
  const read = (page: number) =>
    requestCompanyOperation(operations.peopleSchedules, { query: { ...query, page } });
  const first = await read(1);
  const rest = await Promise.all(
    Array.from({ length: Math.max(first.meta.totalPages - 1, 0) }, (_, at) => read(at + 2)),
  );
  return [first, ...rest].flatMap(({ items }) => items);
}
