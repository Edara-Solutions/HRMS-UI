import type { z } from "zod";

/** Input accepted by the operation before its request schema parses it. */
export type OperationInput<Operation extends { requestSchema: z.ZodType }> = z.input<
  Operation["requestSchema"]
>;

type Digit = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9;
type SuccessStatus = `2${Digit}${Digit}`;

type SuccessValue<Schema> = Schema extends null
  ? undefined
  : Schema extends z.ZodType
    ? z.output<Schema>
    : never;

/** Parsed output for the declared success statuses. A missing body schema yields undefined. */
export type OperationResult<Operation extends { responses: object }> = Operation extends {
  responses: infer Responses;
}
  ? SuccessValue<Responses[Extract<keyof Responses, SuccessStatus>]>
  : never;
