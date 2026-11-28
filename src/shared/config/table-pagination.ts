import { z } from "zod";

const pageSizeSchema = z.coerce.number().int().min(1).max(100);

export const tablePageSizes = z
  .string()
  .transform((value) => [...new Set(value.split(",").map((size) => Number(size.trim())))])
  .pipe(z.array(pageSizeSchema).nonempty())
  .catch([10, 20, 50, 100])
  .parse(import.meta.env.VITE_TABLE_PAGE_SIZES);

export const tablePageSizeSchema = pageSizeSchema.refine((size) => tablePageSizes.includes(size));

export const defaultTablePageSize = tablePageSizeSchema
  .catch(tablePageSizes[0])
  .parse(import.meta.env.VITE_TABLE_DEFAULT_PAGE_SIZE);
