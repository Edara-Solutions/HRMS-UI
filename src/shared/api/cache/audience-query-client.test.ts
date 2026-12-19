import { describe, expect, it, vi } from "bun:test";

import { ContractViolation } from "../contracts/contract-runtime";
import { companyQueryClient } from "./company-query-client";
import { platformQueryClient } from "./platform-query-client";

describe("audience query clients", () => {
  /**
   * @given A Company query throws a contract error.
   * @when The Company query client fetches the resource.
   * @then The error propagates after one attempt.
   */
  it("does not retry an invalid Company operation contract", async () => {
    const queryFn = vi.fn(async () => {
      throw new ContractViolation({
        audience: "company",
        key: "GET /api/v1/company/me",
        phase: "response",
        status: 200,
      });
    });
    await expect(
      companyQueryClient.fetchQuery({
        queryKey: ["company", "identity", "me"],
        queryFn,
        retryDelay: 0,
      }),
    ).rejects.toBeInstanceOf(ContractViolation);
    expect(queryFn).toHaveBeenCalledOnce();
    companyQueryClient.clear();
  });

  /**
   * @given The Company and Platform caches use the same profile key.
   * @when The Company cache is cleared.
   * @then The Platform profile is still present.
   */
  it("keeps equal resource keys isolated across audiences", () => {
    companyQueryClient.setQueryData(["profile"], { firstName: "Company reader" });
    platformQueryClient.setQueryData(["profile"], { firstName: "Platform reader" });
    companyQueryClient.clear();
    expect(platformQueryClient.getQueryData(["profile"])).toEqual({ firstName: "Platform reader" });
    platformQueryClient.clear();
  });
});
