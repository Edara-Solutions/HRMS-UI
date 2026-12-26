import { expectTypeOf, it } from "bun:test";

import type { z } from "zod";

import type { SuccessResponse as JobResponse } from "@/generated/company/get-api-v1-company-jobs-jobpublicid";
import type { SuccessResponse as SetupResponse } from "@/generated/company/get-api-v1-company-setup";
import type { operation as requestPasswordReset } from "@/generated/company/post-api-v1-company-auth-password-reset-request";
import type {
  companyOrganizationOperations as operations,
  CompanySetup,
  OperationInput,
  OperationResult,
} from "@/shared/api";

/**
 * @given Job creation requires a name and accepts a second name, and a separate schema supplies a default.
 * @when The compiler extracts the inputs accepted by the two request schemas.
 * @then The job name stays required, and the second name and the defaulted input may be omitted.
 */
it("uses request input types before schema defaults", () => {
  expectTypeOf<OperationInput<typeof operations.createJob>["body"]>().toEqualTypeOf<{
    name: string;
    secondName?: string | null;
  }>();
  expectTypeOf<OperationInput<{ requestSchema: z.ZodDefault<z.ZodString> }>>().toEqualTypeOf<
    string | undefined
  >();
});

/**
 * @given Company Jobs and Company Setup use the generated Company schemas.
 * @when The compiler extracts their result types and checks the shared Setup type.
 * @then Each result matches its generated success type.
 */
it("matches the generated Job and Setup responses", () => {
  expectTypeOf<OperationResult<typeof operations.job>>().toEqualTypeOf<JobResponse>();
  expectTypeOf<OperationResult<typeof operations.setup>>().toEqualTypeOf<SetupResponse>();
  expectTypeOf<CompanySetup>().toEqualTypeOf<SetupResponse>();
});

/**
 * @given An operation can return a success body or an empty success, as well as a failure.
 * @when The compiler extracts the successful result shapes.
 * @then It includes the parsed body and undefined and excludes the failure body.
 */
it("derives only success shapes and handles empty responses", () => {
  expectTypeOf<
    OperationResult<{
      responses: { "201": z.ZodNumber; "204": null; "400": z.ZodString };
    }>
  >().toEqualTypeOf<number | undefined>();
  expectTypeOf<OperationResult<typeof operations.deleteJob>>().toEqualTypeOf<undefined>();
  expectTypeOf<OperationResult<typeof requestPasswordReset>>().toEqualTypeOf<undefined>();
});
