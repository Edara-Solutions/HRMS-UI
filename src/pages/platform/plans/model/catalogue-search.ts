import { z } from "zod";

import { platformPlanOperations as operations } from "@/shared/api";
import { tablePageSizeSchema } from "@/shared/config";

export const catalogueSearchSchema = operations.plans.requestSchema.shape.query
  .extend({
    page: z.coerce.number().int().min(1).optional().catch(undefined),
    pageSize: tablePageSizeSchema.optional().catch(undefined),
  })
  .partial()
  .catch({});
export type CatalogueSearch = z.output<typeof catalogueSearchSchema>;
export const marketSearchSchema = operations.effective.requestSchema.shape.query
  .partial()
  .catch({});
