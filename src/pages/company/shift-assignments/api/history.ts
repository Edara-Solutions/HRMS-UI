import { infiniteQueryOptions, queryOptions } from "@tanstack/react-query";

import {
  companyPeopleOperations as operations,
  companyQueryKey,
  requestCompanyOperation,
} from "@/shared/api";

import type { AssignmentCorrection, DayCorrection } from "../model/history";

/**
 * A history read with reasons is kept apart from one read without them, and neither outlives the
 * panel showing it: a reason is not left behind once the right to it is gone.
 */
export const assignmentHistoryQuery = (identity: string, publicId: string, reasons: boolean) =>
  queryOptions({
    queryKey: companyQueryKey(
      identity,
      operations.listShiftAssignments,
      publicId,
      reasons ? "reasons" : "plain",
    ),
    queryFn: ({ signal }) =>
      requestCompanyOperation(operations.listShiftAssignments, { params: { publicId } }, signal),
    gcTime: 0,
  });

const DAY_CHANGES_PAGE = 100;

/** The server lists days oldest first, so the newest are on the last page and are read first. */
export const dayChangeHistoryQuery = (identity: string, publicId: string, reasons: boolean) =>
  infiniteQueryOptions({
    queryKey: companyQueryKey(
      identity,
      operations.listDayChanges,
      publicId,
      reasons ? "reasons" : "plain",
    ),
    queryFn: async ({ pageParam, signal }) => {
      const read = (page: number) =>
        requestCompanyOperation(
          operations.listDayChanges,
          { params: { publicId }, query: { page, pageSize: DAY_CHANGES_PAGE } },
          signal,
        );
      if (pageParam !== null) return read(pageParam);
      const first = await read(1);
      return first.meta.totalPages > 1 ? read(first.meta.totalPages) : first;
    },
    initialPageParam: null as number | null,
    getNextPageParam: ({ meta }) => (meta.page > 1 ? meta.page - 1 : undefined),
    gcTime: 0,
  });

/** Every history of this person, to be read again once it has changed. */
export const historyRoots = (identity: string, publicId: string) => [
  companyQueryKey(identity, operations.listShiftAssignments, publicId),
  companyQueryKey(identity, operations.listDayChanges, publicId),
];

const preview = { gcTime: 0, retry: false } as const;

export const correctionPreviewQuery = (
  identity: string,
  publicId: string,
  body: AssignmentCorrection | null,
) =>
  queryOptions({
    queryKey: companyQueryKey(
      identity,
      operations.previewCorrection,
      publicId,
      JSON.stringify(body),
    ),
    queryFn: ({ signal }) =>
      requestCompanyOperation(operations.previewCorrection, { params: { publicId }, body }, signal),
    ...preview,
  });

export const dayCorrectionPreviewQuery = (
  identity: string,
  publicId: string,
  body: DayCorrection | null,
) =>
  queryOptions({
    queryKey: companyQueryKey(
      identity,
      operations.previewDayCorrection,
      publicId,
      JSON.stringify(body),
    ),
    queryFn: ({ signal }) =>
      requestCompanyOperation(
        operations.previewDayCorrection,
        { params: { publicId }, body },
        signal,
      ),
    ...preview,
  });

export const cancellationPreviewQuery = (
  identity: string,
  publicId: string,
  assignmentPublicId: string,
) =>
  queryOptions({
    queryKey: companyQueryKey(
      identity,
      operations.previewCancellation,
      publicId,
      assignmentPublicId,
    ),
    queryFn: ({ signal }) =>
      requestCompanyOperation(
        operations.previewCancellation,
        { params: { publicId, assignmentPublicId } },
        signal,
      ),
    ...preview,
  });

export const correctionPreviewRoots = (identity: string) => [
  companyQueryKey(identity, operations.previewCorrection),
  companyQueryKey(identity, operations.previewDayCorrection),
  companyQueryKey(identity, operations.previewCancellation),
];

export type HistoryChange =
  | { kind: "shift"; publicId: string; body: AssignmentCorrection; reason: string }
  | { kind: "day"; publicId: string; body: DayCorrection; reason: string }
  | { kind: "cancel"; publicId: string; assignmentPublicId: string };

export function saveHistoryChange(change: HistoryChange): Promise<unknown> {
  const { publicId } = change;
  if (change.kind === "cancel")
    return requestCompanyOperation(operations.cancelShiftAssignment, {
      params: { publicId, assignmentPublicId: change.assignmentPublicId },
    });
  const reason = change.reason.trim();
  return change.kind === "shift"
    ? requestCompanyOperation(operations.correctAssignments, {
        params: { publicId },
        body: { ...change.body, reason },
      })
    : requestCompanyOperation(operations.correctDayChange, {
        params: { publicId },
        body: { ...change.body, reason },
      });
}
