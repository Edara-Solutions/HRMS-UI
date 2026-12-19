import { describe, expect, it } from "bun:test";

import { operation as login } from "@/generated/company/post-api-v1-company-auth-login";
import { operation as logout } from "@/generated/company/post-api-v1-company-auth-logout";

import { ContractViolation } from "../contracts/contract-runtime";
import { readOperationResponse } from "./operation-response";

describe("generated operation response boundary", () => {
  /**
   * @given Logout declares a bodyless 204.
   * @when The response reader receives an empty 204.
   * @then It resolves to undefined.
   */
  it("accepts an empty declared logout response", async () => {
    await expect(
      readOperationResponse(logout, new Response(null, { status: 204 })),
    ).resolves.toBeUndefined();
  });

  /**
   * @given A response declared as JSON contains invalid data.
   * @when The response reader parses it.
   * @then It raises a contract violation without retaining the raw payload.
   */
  it("bounds malformed JSON diagnostics without retaining the secret response", async () => {
    const result = readOperationResponse(
      login,
      new Response("secret-canary-invalid-json", { status: 200 }),
    );
    await expect(result).rejects.toBeInstanceOf(ContractViolation);
    await expect(result).rejects.not.toHaveProperty(
      "message",
      expect.stringContaining("secret-canary"),
    );
  });
});
