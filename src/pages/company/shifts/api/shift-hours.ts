import { type QueryClient, queryOptions } from "@tanstack/react-query";

import { companyShiftsQuery } from "@/features/company-shifts";
import {
  companyOrganizationOperations as operations,
  companyQueryKey,
  type OperationInput,
  OperationRefusal,
  type OperationResult,
  requestCompanyOperation,
} from "@/shared/api";

import type { HoursChange } from "../model/hours-change";
import { companyShiftQuery } from "./company-shifts";

type ChangeHoursBody = OperationInput<typeof operations.changeShiftHours>["body"];

export function shiftHoursQuery(userPublicId: string, shiftPublicId: string) {
  return queryOptions({
    queryKey: companyQueryKey(userPublicId, operations.shiftHours, shiftPublicId),
    queryFn: ({ signal }) => readShiftHours(shiftPublicId, signal),
  });
}

export const readShiftHours = (shiftPublicId: string, signal?: AbortSignal) =>
  requestCompanyOperation(operations.shiftHours, { params: { shiftPublicId } }, signal);

/**
 * What a change would give, without making it. Each change is asked on its own, and again when the
 * hours it was asked against have been read anew.
 */
export function hoursPreviewQuery(
  userPublicId: string,
  shiftPublicId: string,
  hoursReadAt: number,
  change: HoursChange | null,
  /** Given the hours as read just before, which the answer is about. */
  onRead: (hours: OperationResult<typeof operations.shiftHours>) => void,
) {
  return queryOptions({
    queryKey: companyQueryKey(
      userPublicId,
      operations.previewShiftHours,
      shiftPublicId,
      hoursReadAt,
      JSON.stringify(change),
    ),
    queryFn: async ({ signal }) => {
      // Someone else may have changed them since they were shown.
      const params = { shiftPublicId };
      const hours = await readShiftHours(shiftPublicId, signal);
      // A preview that was given up must not put its hours on the page.
      signal.throwIfAborted();
      onRead(hours);
      return requestCompanyOperation(
        operations.previewShiftHours,
        { params, body: change },
        signal,
      );
    },
    enabled: Boolean(userPublicId) && change !== null,
    gcTime: 0,
    // A refusal is an answer, to be shown at once; "Try again" covers the rest.
    retry: false,
  });
}

/** Whatever a change or a cancel answered, the hours, the Shift and the list may have changed. */
export function refreshShiftHours(client: QueryClient, userPublicId: string, publicId: string) {
  return Promise.all(
    [
      shiftHoursQuery(userPublicId, publicId),
      companyShiftQuery(userPublicId, publicId),
      companyShiftsQuery(userPublicId),
    ].map(({ queryKey }) => client.invalidateQueries({ queryKey })),
  );
}

export const changeShiftHours = ({
  shiftPublicId,
  body,
}: {
  shiftPublicId: string;
  body: ChangeHoursBody;
}) => requestCompanyOperation(operations.changeShiftHours, { params: { shiftPublicId }, body });

export const cancelShiftHours = (params: { shiftPublicId: string; hoursPublicId: string }) =>
  requestCompanyOperation(operations.cancelShiftHours, { params });

/** The hours are no longer what the change was made against. */
export const isHoursConflict = (error: unknown) =>
  error instanceof OperationRefusal && error.status === 409 && !error.clashingPeople;

/** Who the change would give overlapping work, when that is why it was refused. */
export const clashingPeople = (error: unknown) =>
  error instanceof OperationRefusal ? error.clashingPeople : undefined;
