import { describe, expect, it } from "bun:test";

import { operation as plansOperation } from "@/generated/public/get-api-v1-public-plans";
import { operation as healthOperation } from "@/generated/public/get-health";

import { ContractViolation } from "./contract-runtime";

describe("generated audience contracts", () => {
  /**
   * @given Health declares separate success and unavailable response schemas.
   * @when The parser receives valid responses, an undeclared status or an invalid body.
   * @then Only the two valid responses pass.
   */
  it("keeps exact health statuses and validates each body", () => {
    expect(
      healthOperation.parseResponse(200, { ok: true, timestamp: "2026-09-26T12:00:00Z" }),
    ).toEqual({ ok: true, timestamp: "2026-09-26T12:00:00Z" });
    expect(healthOperation.parseResponse(503, { ok: false })).toEqual({ ok: false });
    expect(() => healthOperation.parseResponse(201, { ok: true })).toThrow(ContractViolation);
    expect(() => healthOperation.parseResponse(200, { ok: "yes" })).toThrow(ContractViolation);
  });

  /**
   * @given The public plans endpoint declares a bad request response.
   * @when Its problem type and instance are relative paths.
   * @then The contract accepts the response.
   */
  it("accepts relative RFC URI references in declared problem responses", () => {
    expect(() =>
      plansOperation.parseResponse(400, {
        type: "/problems/invalid-market",
        title: "Invalid market",
        status: 400,
        detail: "Currency is required",
        instance: "/api/v1/public/plans",
        traceId: "0123456789abcdef0123456789abcdef",
      }),
    ).not.toThrow();
  });

  /**
   * @given A currency query contains a private email address.
   * @when The request fails validation.
   * @then The contract error omits the submitted address.
   */
  it("keeps violation messages bounded to provenance identifiers", () => {
    const forbidden = "forbidden-secret@example.com";
    let thrown: unknown;
    try {
      plansOperation.parseRequest({ query: { currencyCode: forbidden } });
    } catch (error) {
      thrown = error;
    }
    expect(thrown).toBeInstanceOf(ContractViolation);
    expect(String(thrown)).not.toContain(forbidden);
  });
});
