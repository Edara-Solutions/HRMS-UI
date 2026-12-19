import { describe, expect, it } from "bun:test";

import { generatedRefusalModes } from "@/generated/authorization";

import { ContractViolation } from "../contracts/contract-runtime";
import { OperationRefusal } from "../transport/operation-request";
import { classifyMutationFailure } from "./mutation-outcome";

const operation = {
  audience: "company" as const,
  key: "PATCH /api/v1/company/profile",
  parseResponse: () => undefined,
};

function refusal(status: number, problem: Record<string, unknown> = {}) {
  return new OperationRefusal(operation, status, { detail: "raw-canary", ...problem });
}

describe("mutation outcome classification", () => {
  /**
   * @given A 403 carries an allowed Company access mode.
   * @when The mapper classifies the refusal.
   * @then The restricted outcome preserves that mode.
   */
  it.each(generatedRefusalModes)("maps a validated %s access denial to its mode", (mode) => {
    expect(classifyMutationFailure(refusal(403, { code: "COMPANY_ACCESS_DENIED", mode }))).toEqual({
      kind: "access-restricted",
      mode,
    });
  });

  /**
   * @given A 400 names invalid email and name fields.
   * @when The mapper classifies the refusal.
   * @then The result contains both fields and omits raw detail.
   */
  it("maps declared 400 field paths to field names and never carries backend text", () => {
    const outcome = classifyMutationFailure(refusal(400, { invalidParams: ["/email", "/name"] }));
    expect(outcome).toEqual({ kind: "invalid", fields: ["email", "name"] });
    expect(JSON.stringify(outcome)).not.toContain("raw-canary");
  });

  /**
   * @given A 422 names the job field.
   * @when The mapper classifies the refusal.
   * @then The invalid outcome names jobPublicId.
   */
  it("maps a 422 business-rule refusal that names its field to that field", () => {
    expect(classifyMutationFailure(refusal(422, { invalidParams: ["/jobPublicId"] }))).toEqual({
      kind: "invalid",
      fields: ["jobPublicId"],
    });
  });

  /**
   * @given Refusals, conflicts and server failures have different recovery actions.
   * @when The mapper classifies 403, stale responses, 503 and fetch errors.
   * @then The results distinguish refused, stale and uncertain outcomes.
   */
  it("keeps a 403 refusal, stale conflicts and ambiguous failures distinct", () => {
    expect(classifyMutationFailure(refusal(403))).toEqual({ kind: "refused" });
    for (const status of [404, 409, 412, 422])
      expect(classifyMutationFailure(refusal(status))).toEqual({ kind: "stale" });
    expect(classifyMutationFailure(refusal(503))).toEqual({ kind: "uncertain" });
    expect(classifyMutationFailure(new TypeError("Failed to fetch"))).toEqual({
      kind: "uncertain",
    });
  });

  /**
   * @given A response violates its schema.
   * @when The mapper classifies the contract error.
   * @then The outcome identifies a contract fault.
   */
  it("treats a malformed contract as its own outcome", () => {
    expect(
      classifyMutationFailure(
        new ContractViolation({ audience: "company", key: operation.key, phase: "response" }),
      ),
    ).toEqual({ kind: "contract" });
  });

  /**
   * @given An undeclared 503 may follow a mutation.
   * @when The mapper classifies the unexpected status.
   * @then The effect remains uncertain.
   */
  it("treats an undeclared server failure status as an unknown effect, not a contract fault", () => {
    expect(
      classifyMutationFailure(
        new ContractViolation({
          audience: "company",
          key: operation.key,
          phase: "status",
          status: 503,
        }),
      ),
    ).toEqual({ kind: "uncertain" });
  });
});
