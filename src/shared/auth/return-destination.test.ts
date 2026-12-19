import { describe, expect, it } from "bun:test";

import { safeReturnDestination } from "./return-destination";

describe("audience return destination", () => {
  /**
   * @given A Company return URL contains a query and fragment.
   * @when The app prepares the post-login destination.
   * @then It keeps the Company profile path and removes the query and fragment.
   */
  it("keeps a same-audience destination without credential-bearing search or fragment", () => {
    expect(safeReturnDestination("company", "/company/me/profile?token=secret#credential")).toBe(
      "/company/me/profile",
    );
  });

  /**
   * @given The requested return destination is external, malformed, outside Company or part of credential completion.
   * @when The Company portal validates the supplied path.
   * @then It falls back to the Company dashboard.
   */
  it.each([
    "https://attacker.invalid/company/dashboard",
    "//attacker.invalid/company/dashboard",
    "/platform/dashboard",
    "/admin/dashboard",
    "/company/%2e%2e/platform/dashboard",
    "/company/../platform/dashboard",
    "/company/%252e%252e/platform/dashboard",
    "/company\\dashboard",
    "/company/login",
    "/company/accept-invitation",
    "/company/password-reset/confirm",
    "/company/change-password",
    "/company/%zz",
  ])("rejects unsafe or credential-completion destination %s", (destination) => {
    expect(safeReturnDestination("company", destination)).toBe("/company/dashboard");
  });

  /**
   * @given Platform receives one Company destination and one valid Platform path.
   * @when The app resolves both return destinations.
   * @then The foreign path falls back to Platform dashboard and the Platform sessions path is retained.
   */
  it("uses the Platform fallback independently", () => {
    expect(safeReturnDestination("platform", "/company/dashboard")).toBe("/platform/dashboard");
    expect(safeReturnDestination("platform", "/platform/me/sessions")).toBe(
      "/platform/me/sessions",
    );
  });
});
