import { afterEach, describe, expect, it } from "bun:test";

import { renderHook } from "@testing-library/react";

import { platformSessionFixture } from "../../../test/audience-fixtures";
import { usePlatformSession } from "../../auth/platform-session";
import { usePlatformAccess } from "./platform-access";

function accessFor(roleNames: string[], permissions: string[]) {
  usePlatformSession.getState().setSession(platformSessionFixture({ roleNames, permissions }));
  return renderHook(() => usePlatformAccess()).result.current;
}

afterEach(() => usePlatformSession.getState().clearSession());

describe("Platform access", () => {
  /**
   * @given An operator has permission to assign roles.
   * @when The hook checks a reserved role assignment for Support and SUPER_ADMIN.
   * @then Only SUPER_ADMIN can submit the assignment.
   */
  it("requires current root standing for reserved authority operations", () => {
    const assign = "POST /api/v1/platform/role-assignments";
    expect(accessFor(["Support"], ["platform-roles:assign"]).availability(assign)).toEqual({
      state: "disabled",
      reason: "prerequisite",
    });
    expect(accessFor(["SUPER_ADMIN"], ["platform-roles:assign"]).availability(assign)).toEqual({
      state: "enabled",
    });
  });

  /**
   * @given A SUPER_ADMIN has no action permissions.
   * @when The hook checks role deletion.
   * @then The action is hidden.
   */
  it("never lets the root role name stand in for a permission", () => {
    expect(
      accessFor(["SUPER_ADMIN"], []).availability("DELETE /api/v1/platform/roles/{rolePublicId}"),
    ).toEqual({ state: "hidden" });
  });

  /**
   * @given A Support operator has platform-users:suspend.
   * @when The hook checks ordinary user suspension.
   * @then The action is enabled.
   */
  it("does not add the root prerequisite to ordinary roster operations", () => {
    expect(
      accessFor(["Support"], ["platform-users:suspend"]).availability(
        "POST /api/v1/platform/users/{publicId}/suspend",
      ),
    ).toEqual({ state: "enabled" });
  });
  /**
   * @given An operator supplies an operation key outside the generated catalog.
   * @when The hook projects availability.
   * @then The action is hidden.
   */
  it("hides an unknown generated key instead of projecting unverified authority", () => {
    expect(accessFor(["SUPER_ADMIN"], []).availability("toString")).toEqual({ state: "hidden" });
  });

  /**
   * @given Operators have different combinations of delegation permissions.
   * @when The hook checks diagnostic test sends for live and inactive sessions.
   * @then Both permissions and a live session are required.
   */
  it("grants a delegated operation only with delegation:open, its own action and a live session", () => {
    const update =
      "POST /api/v1/platform/access-sessions/{sessionPublicId}/email-diagnostics/test-sends";
    expect(accessFor([], ["delegation:open"]).delegatedAvailability(update, "live")).toEqual({
      state: "hidden",
    });
    expect(
      accessFor([], ["delegation:email-diagnostics:test-send"]).delegatedAvailability(
        update,
        "live",
      ),
    ).toEqual({ state: "hidden" });
    const granted = accessFor([], ["delegation:open", "delegation:email-diagnostics:test-send"]);
    expect(granted.delegatedAvailability(update, "live")).toEqual({ state: "enabled" });
    expect(granted.delegatedAvailability(update, "inactive")).toEqual({
      state: "disabled",
      reason: "access-session-inactive",
    });
    expect(
      accessFor(["SUPER_ADMIN"], ["delegation:open"]).delegatedAvailability(update, "live"),
    ).toEqual({ state: "hidden" });
  });
});
