import { queryOptions } from "@tanstack/react-query";
import {
  platformCompanyOperations as operations,
  platformQueryKey,
  requestPlatformOperation,
} from "@/shared/api";
export function companiesQuery(userPublicId: string, page: number, limit: number, search?: string) {
  return queryOptions({
    queryKey: platformQueryKey(userPublicId, operations.companies, page, limit, search ?? ""),
    queryFn: ({ signal }) =>
      requestPlatformOperation(
        operations.companies,
        { query: { page, limit, ...(search ? { search } : {}) } },
        signal,
      ),
    select: (data) => ({
      ...data,
      data: data.data.map(
        ({ publicId, name, companyCode, country, lifecycleStatus, isActive, createdAt }) => ({
          publicId,
          name,
          companyCode,
          country,
          lifecycleStatus,
          isActive,
          createdAt,
        }),
      ),
    }),
  });
}
