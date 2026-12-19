import { z } from "zod";

import { tablePageSizeSchema } from "@/shared/config";

export const pageSearchSchema = z.object({
  page: z.coerce.number().int().min(1).catch(1),
  pageSize: tablePageSizeSchema.optional().catch(undefined),
  q: z.string().max(100).optional(),
});
export type CompaniesSearch = z.infer<typeof pageSearchSchema>;
