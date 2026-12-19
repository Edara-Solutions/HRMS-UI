import { describe, expect, it } from "bun:test";

import { pageDestination } from "./page-destination";

describe("page navigation boundary", () => {
  /**
   * @given A page destination that is protocol-relative, uses a backslash or tab to hide a host, or is an absolute https URL.
   * @when The destination is resolved.
   * @then It throws an invalid page destination error.
   */
  it.each(["//evil.example", "/\\evil.example", "/\t/evil.example", "https://evil.example"])(
    "rejects off-origin destination %s",
    (to) => {
      expect(() => pageDestination({ to })).toThrow("Invalid page destination");
    },
  );
  it("encodes identifiers and preserves only explicit URL search", () => {
    expect(
      pageDestination({
        to: "/platform/leads/$publicId",
        params: { publicId: "a/b" },
        search: { page: 2, cursor: undefined },
      }),
    ).toBe("/platform/leads/a%2Fb?page=2");
  });
});
