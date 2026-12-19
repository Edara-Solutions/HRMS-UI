// @vitest-environment node

import { describe, expect, it } from "bun:test";

import { readBackendErrorMessage } from "./error-mapper";

describe("readBackendErrorMessage", () => {
  /**
   * @given A response includes a string detail.
   * @when The error reader parses it.
   * @then It returns the supplied detail.
   */
  it("reads detail from the locked problem response", async () => {
    const response = Response.json({ detail: "Invitation has expired" });

    expect(await readBackendErrorMessage(response)).toBe("Invitation has expired");
  });

  /**
   * @given A response only includes the retired error field.
   * @when The error reader parses it.
   * @then The result is null.
   */
  it("ignores the retired legacy error field", async () => {
    const response = Response.json({ error: "Invalid credentials" }, { status: 429 });

    expect(await readBackendErrorMessage(response)).toBeNull();
  });

  /**
   * @given A response includes numeric detail.
   * @when The error reader parses it.
   * @then The result is null.
   */
  it("ignores malformed problem responses", async () => {
    const response = Response.json({ detail: 422 });

    expect(await readBackendErrorMessage(response)).toBeNull();
  });
});
