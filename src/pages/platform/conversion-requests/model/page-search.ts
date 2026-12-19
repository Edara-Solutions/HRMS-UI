import { z } from "zod";

import type { platformLeadOperations } from "@/shared/api";
import { defaultTablePageSize, tablePageSizeSchema } from "@/shared/config";
import { parseDateEdgeSearchValue } from "@/shared/lib/date-edge";

type ConversionRequestStatus = z.output<
  typeof platformLeadOperations.requests.requestSchema
>["query"]["status"];

const requestStatuses = [
  "PENDING",
  "APPROVED",
  "REJECTED",
] as const satisfies readonly ConversionRequestStatus[];

const dateEdgeSearchSchema = z.preprocess(
  parseDateEdgeSearchValue,
  z
    .object({
      date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      edgeDateType: z.enum(["inclusive", "exclusive"]),
    })
    .optional(),
);

export const pageSearchSchema = z.object({
  status: z.enum(requestStatuses).optional().catch("PENDING"),
  createdFrom: dateEdgeSearchSchema.catch(undefined),
  createdTo: dateEdgeSearchSchema.catch(undefined),
  page: z.coerce.number().int().min(1).catch(1),
  pageSize: tablePageSizeSchema.catch(defaultTablePageSize),
});
export type RequestSearch = z.output<typeof pageSearchSchema>;
