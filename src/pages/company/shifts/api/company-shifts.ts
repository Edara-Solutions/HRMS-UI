import { queryOptions } from "@tanstack/react-query";

import {
  companyOrganizationOperations as operations,
  companyQueryKey,
  type OperationInput,
  OperationRefusal,
  type OperationResult,
  requestCompanyOperation,
  sendCompanyCommand,
} from "@/shared/api";

export type Shift = OperationResult<typeof operations.shift>;
export type CreateShiftBody = OperationInput<typeof operations.createShift>["body"];

export function companyShiftQuery(userPublicId: string, shiftPublicId: string) {
  return queryOptions({
    queryKey: companyQueryKey(userPublicId, operations.shift, shiftPublicId),
    queryFn: ({ signal }) =>
      requestCompanyOperation(operations.shift, { params: { shiftPublicId } }, signal),
  });
}

export const createShift = (body: CreateShiftBody) =>
  requestCompanyOperation(operations.createShift, { body });

export const renameShift = ({
  publicId,
  patch,
}: {
  publicId: string;
  patch: OperationInput<typeof operations.renameShift>["body"];
}) =>
  requestCompanyOperation(operations.renameShift, {
    params: { shiftPublicId: publicId },
    body: patch,
  });

export const deleteShift = (shiftPublicId: string) =>
  sendCompanyCommand(operations.deleteShift, { params: { shiftPublicId } });

/** The field paths a save was refused about; empty for any other failure. */
export const refusedShiftFields = (error: unknown): readonly string[] =>
  error instanceof OperationRefusal && [400, 422].includes(error.status) ? error.invalidParams : [];
