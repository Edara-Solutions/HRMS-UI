import { queryOptions } from "@tanstack/react-query";

import {
  platformCompanyOperations as operations,
  platformQueryKey,
  requestPlatformOperation,
} from "@/shared/api";

export function expireTrials() {
  return requestPlatformOperation(operations.expireTrials, {});
}

/** Cursor pages support the global console without inventing a subscription-list endpoint. */
export function registryCursorQuery(userPublicId: string, limit: number, cursor?: string) {
  return queryOptions({
    queryKey: platformQueryKey(userPublicId, operations.cursor, cursor ?? "", limit),
    queryFn: ({ signal }) =>
      requestPlatformOperation(
        operations.cursor,
        { query: { limit, ...(cursor ? { cursor } : {}) } },
        signal,
      ),
    select: (value) => ({
      meta: value.meta,
      companies: value.data.map(({ publicId, name }) => ({ publicId, name })),
    }),
  });
}
