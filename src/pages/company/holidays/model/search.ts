import { z } from "zod";

/** The year on screen; anything else in the address means the current one. */
export const holidaysSearchSchema = z.object({
  year: z.coerce.number().int().min(1970).max(9998).optional().catch(undefined),
});
