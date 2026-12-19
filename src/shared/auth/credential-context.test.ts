import { afterEach, describe, expect, it } from "bun:test";

import {
  clearCredentialContext,
  readCredentialContext,
  retainCredentialContext,
} from "./credential-context";

afterEach(() => {
  clearCredentialContext("company");
  clearCredentialContext("platform");
});

describe("safe credential context", () => {
  /**
   * @given A credential operation has temporary context.
   * @when The client reads it from different portals and session generations.
   * @then Only the matching portal and generation can read it, and local storage stays empty.
   */
  it("keeps only operation context in memory within the same audience and generation", () => {
    retainCredentialContext("company", "company-generation", {
      newEmail: "new@example.test",
      passwordAttempted: true,
    });
    expect(readCredentialContext("company", "company-generation")).toEqual({
      newEmail: "new@example.test",
      passwordAttempted: true,
    });
    expect(readCredentialContext("company", "new-generation")).toBeUndefined();
    expect(readCredentialContext("platform", "company-generation")).toBeUndefined();
    expect(localStorage.getItem("credential-context")).toBeNull();
  });

  /**
   * @given Both portals hold temporary credential context.
   * @when The client clears Company context.
   * @then The Platform email context remains available.
   */
  it("clears only the departing audience", () => {
    retainCredentialContext("company", "company-generation", { passwordAttempted: true });
    retainCredentialContext("platform", "platform-generation", {
      newEmail: "platform@example.test",
    });
    clearCredentialContext("company");
    expect(readCredentialContext("company", "company-generation")).toBeUndefined();
    expect(readCredentialContext("platform", "platform-generation")?.newEmail).toBe(
      "platform@example.test",
    );
  });
});
