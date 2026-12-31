import { queryOptions } from "@tanstack/react-query";

import {
  companyOrganizationOperations as operations,
  companyQueryKey,
  companyReadQuery,
  type OperationInput,
  type OperationResult,
  requestCompanyOperation,
} from "@/shared/api";

export type Holiday = OperationResult<typeof operations.holidays>["items"][number];
export type HolidayBody = OperationInput<typeof operations.createHoliday>["body"];

export type HolidayCorrection = OperationInput<typeof operations.correctHoliday>["body"];
type CorrectionPreview = OperationInput<typeof operations.previewHolidayCorrection>["body"];

/**
 * The Holidays that touch a year, cancelled ones left out. Those a correction replaced or removed
 * are no longer Holidays, and come apart as `earlier`.
 */
export function holidaysQuery(userPublicId: string, year: number) {
  return queryOptions({
    queryKey: companyQueryKey(userPublicId, operations.holidays, year),
    queryFn: async ({ signal }) => {
      const { items } = await requestCompanyOperation(
        operations.holidays,
        { query: { from: `${year}-01-01`, to: `${year}-12-31`, includeCorrected: true } },
        signal,
      );
      return {
        items: items.filter((holiday) => !holiday.corrected),
        earlier: items.filter((holiday) => holiday.corrected),
      };
    },
  });
}

export const correctHoliday = (body: HolidayCorrection) =>
  requestCompanyOperation(operations.correctHoliday, { body });

/** How many people and Managers a correction would tell; nothing is written. */
export function correctionPreviewQuery(userPublicId: string, body: CorrectionPreview) {
  return queryOptions({
    queryKey: companyQueryKey(
      userPublicId,
      operations.previewHolidayCorrection,
      JSON.stringify(body),
    ),
    queryFn: ({ signal }) =>
      requestCompanyOperation(operations.previewHolidayCorrection, { body }, signal),
    gcTime: 0,
    retry: false,
  });
}

export const holidayBranchesQuery = (userPublicId: string) =>
  companyReadQuery(userPublicId, operations.listBranches);

export const createHoliday = (body: HolidayBody) =>
  requestCompanyOperation(operations.createHoliday, { body });

export const changeHoliday = (holidayPublicId: string, body: HolidayBody) =>
  requestCompanyOperation(operations.changeHoliday, { params: { holidayPublicId }, body });

export const cancelHoliday = (holidayPublicId: string) =>
  requestCompanyOperation(operations.cancelHoliday, { params: { holidayPublicId } });

/** How many people saving this would tell; nothing is written. */
export function previewQuery(userPublicId: string, id: string | null, body: HolidayBody) {
  return queryOptions({
    queryKey: companyQueryKey(
      userPublicId,
      operations.previewHoliday,
      id ?? "",
      JSON.stringify(body),
    ),
    queryFn: ({ signal }) =>
      id
        ? requestCompanyOperation(
            operations.previewHolidayChange,
            { params: { holidayPublicId: id }, body },
            signal,
          )
        : requestCompanyOperation(operations.previewHoliday, { body }, signal),
    gcTime: 0,
    retry: false,
  });
}

export type HolidayBulk = OperationInput<typeof operations.addHolidays>["body"];

export const addHolidays = (body: HolidayBulk) =>
  requestCompanyOperation(operations.addHolidays, { body });

/** What adding them would do; nothing is written. */
export function bulkPreviewQuery(userPublicId: string, body: HolidayBulk) {
  return queryOptions({
    queryKey: companyQueryKey(userPublicId, operations.previewHolidays, JSON.stringify(body)),
    queryFn: ({ signal }) => requestCompanyOperation(operations.previewHolidays, { body }, signal),
    gcTime: 0,
    retry: false,
  });
}

export function cancelPreviewQuery(userPublicId: string, holidayPublicId: string) {
  return queryOptions({
    queryKey: companyQueryKey(userPublicId, operations.previewHolidayCancel, holidayPublicId),
    queryFn: ({ signal }) =>
      requestCompanyOperation(
        operations.previewHolidayCancel,
        { params: { holidayPublicId } },
        signal,
      ),
    gcTime: 0,
    retry: false,
  });
}
