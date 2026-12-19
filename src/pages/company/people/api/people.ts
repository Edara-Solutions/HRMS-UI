import { keepPreviousData, queryOptions } from "@tanstack/react-query";

import {
  companyPeopleOperations as operations,
  companyQueryKey,
  requestCompanyOperation,
} from "@/shared/api";

import {
  type NewPerson,
  rosterPageSize,
  type RosterSearch,
  type StatusItem,
} from "../model/roster";

export function rosterQuery(userPublicId: string, search: RosterSearch) {
  const query = {
    search: search.q || undefined,
    status: search.status,
    page: search.page ?? 1,
    pageSize: rosterPageSize,
    sort: "nameAsc" as const,
  };
  return queryOptions({
    queryKey: companyQueryKey(userPublicId, operations.users, JSON.stringify(query)),
    queryFn: ({ signal }) => requestCompanyOperation(operations.users, { query }, signal),
    // Only the same identity's previous page may stay visible while the next one loads.
    placeholderData: keepPreviousData,
  });
}

/** Every roster page for this identity, for invalidation after a roster change. */
export function rosterRoot(userPublicId: string) {
  return companyQueryKey(userPublicId, operations.users);
}

/** A fresh preview each time the create form opens; the server may still assign another code. */
export function employeeCodePreviewQuery(userPublicId: string) {
  return queryOptions({
    queryKey: companyQueryKey(userPublicId, operations.employeeCode),
    queryFn: ({ signal }) => requestCompanyOperation(operations.employeeCode, {}, signal),
    staleTime: 0,
    gcTime: 0,
  });
}

export function createPerson(body: NewPerson) {
  return requestCompanyOperation(operations.createUser, { body });
}

export function createPeople(body: NewPerson[]) {
  return requestCompanyOperation(operations.createUsers, { body });
}

/** Moves everyone to one status, each with their own update from `statusChangeItems`. */
export function changePeopleStatus(items: StatusItem[]) {
  return requestCompanyOperation(operations.updateUsers, { body: items });
}

/** Moves everyone to the same Branch, Department or Job, each from the same effective date. */
export function changePeopleAssignment(items: StatusItem[]) {
  return requestCompanyOperation(operations.updateUsers, { body: items });
}

export function deletePeople(publicIds: readonly string[]) {
  return requestCompanyOperation(operations.deleteUsers, { body: { publicIds: [...publicIds] } });
}
