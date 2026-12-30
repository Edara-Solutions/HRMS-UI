import { queryOptions } from "@tanstack/react-query";

import {
  companyPeopleOperations as operations,
  companyQueryKey,
  requestCompanyOperation,
} from "@/shared/api";

import type { AssignmentBody } from "../model/assignment";
import type { BulkBody } from "../model/bulk";

/** What the request would do. Keyed by the whole request, so an answer is never of another one. */
export function assignmentPreviewQuery(
  userPublicId: string,
  publicId: string,
  body: AssignmentBody | null,
) {
  return queryOptions({
    queryKey: companyQueryKey(
      userPublicId,
      operations.previewShiftAssignment,
      publicId,
      JSON.stringify(body),
    ),
    queryFn: ({ signal }) =>
      requestCompanyOperation(
        operations.previewShiftAssignment,
        { params: { publicId }, body },
        signal,
      ),
    gcTime: 0,
    // A refusal is an answer, to be shown at once; "Try again" covers the rest.
    retry: false,
  });
}

export const assignShift = ({ publicId, body }: { publicId: string; body: AssignmentBody }) =>
  requestCompanyOperation(operations.assignShift, { params: { publicId }, body });

/** Every preview of this identity, to ask again once a save has failed. */
export const assignmentPreviewRoot = (userPublicId: string) =>
  companyQueryKey(userPublicId, operations.previewShiftAssignment);

export const bulkPreviewRoot = (userPublicId: string) =>
  companyQueryKey(userPublicId, operations.previewBulkShiftAssignment);

/** What assigning many would do, writing nothing. Keyed by the whole request. */
export const bulkPreviewQuery = (userPublicId: string, body: BulkBody | null) =>
  queryOptions({
    queryKey: [...bulkPreviewRoot(userPublicId), body],
    queryFn: ({ signal }) => {
      if (!body) throw new Error("Nothing to preview");
      return requestCompanyOperation(operations.previewBulkShiftAssignment, { body }, signal);
    },
    gcTime: 0,
    retry: false,
  });

export const assignShiftToMany = (body: BulkBody) =>
  requestCompanyOperation(operations.bulkAssignShift, { body });
