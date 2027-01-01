import { queryOptions } from "@tanstack/react-query";

import {
  companyQueryKey,
  companyScheduleOperations as operations,
  type OperationInput,
  requestCompanyOperation,
} from "@/shared/api";

export type DayChangeBody = OperationInput<typeof operations.previewDayChange>["body"];

export const dayPreviewRoot = (identity: string) =>
  companyQueryKey(identity, operations.previewDayChange);

/** `against` is the day as last read, so that another's change to it asks again. */
export const dayPreviewQuery = (
  identity: string,
  publicId: string,
  body: DayChangeBody | null,
  against: string,
) =>
  queryOptions({
    queryKey: companyQueryKey(
      identity,
      operations.previewDayChange,
      publicId,
      JSON.stringify(body),
      against,
    ),
    queryFn: ({ signal }) => {
      if (!body) throw new Error("Nothing to preview");
      return requestCompanyOperation(
        operations.previewDayChange,
        { params: { publicId }, body },
        signal,
      );
    },
    gcTime: 0,
    retry: false,
  });

export type DayWrite =
  { publicId: string; body: DayChangeBody } | { publicId: string; undo: string };

export function writeDay(write: DayWrite): Promise<unknown> {
  const { publicId } = write;
  return "undo" in write
    ? requestCompanyOperation(operations.cancelDayChange, {
        params: { publicId, dayChangePublicId: write.undo },
      })
    : requestCompanyOperation(operations.saveDayChange, {
        params: { publicId },
        body: write.body,
      });
}
