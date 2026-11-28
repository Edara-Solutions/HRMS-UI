import { z } from "zod";
export const COMPANY_PAGE_SIZES = [10, 20, 50, 100] as const;
export const DEFAULT_COMPANY_PAGE_SIZE = 20;
export const pageSearchSchema = z.object({
  page: z.coerce.number().int().min(1).catch(1),
  pageSize: z.coerce
    .number()
    .refine((size) => COMPANY_PAGE_SIZES.some((option) => option === size))
    .optional()
    .catch(undefined),
  q: z.string().max(100).optional(),
});
export type CompaniesSearch = z.infer<typeof pageSearchSchema>;
