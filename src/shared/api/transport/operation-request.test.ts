import { afterEach, describe, expect, it, vi } from "bun:test";

import { operation as companyMe } from "@/generated/company/get-api-v1-company-me";
import { operation as logout } from "@/generated/company/post-api-v1-company-auth-logout";
import { operation as platformLogout } from "@/generated/platform/post-api-v1-platform-auth-logout";

import { ContractViolation } from "../contracts/contract-runtime";
import { createAudienceClient } from "./audience-client";
import { executeOperationRequest } from "./operation-request";

afterEach(() => vi.unstubAllGlobals());

/** One tab on its own: what storage holds is what the tab holds. */
const heldTokens = (accessToken: string, refreshToken: string) => ({
  accessToken,
  refreshToken,
  sessionId: "session",
  expiresIn: 900,
  mustChangePassword: false,
});

function companyClient() {
  return createAudienceClient({
    audience: "company",
    getAccessToken: () => "company-token",
    getRefreshToken: () => "company-refresh",
    takeLatestTokens: () => heldTokens("company-token", "company-refresh"),
    getSessionGeneration: () => "company-generation",
    refresh: vi.fn(),
    updateTokens: vi.fn(),
    clearSession: vi.fn(),
  });
}

describe("explicit generated operation request", () => {
  /**
   * @given A Company read gets a malformed 401 body.
   * @when The executor validates the response.
   * @then It raises a contract violation and preserves the session without refreshing.
   * @reviewed 19e44555dbc9c3c41bc04e27
   */
  it("does not refresh or clear credentials for a malformed unauthorized response", async () => {
    const refresh = vi.fn();
    const clearSession = vi.fn();
    const client = createAudienceClient({
      audience: "company",
      getAccessToken: () => "company-token",
      getRefreshToken: () => "company-refresh",
      takeLatestTokens: () => heldTokens("company-token", "company-refresh"),
      getSessionGeneration: () => "generation",
      refresh,
      updateTokens: vi.fn(),
      clearSession,
    });
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response('{"detail":"internal-canary"}', { status: 401 })),
    );
    await expect(executeOperationRequest(client, companyMe, {})).rejects.toBeInstanceOf(
      ContractViolation,
    );
    expect(refresh).not.toHaveBeenCalled();
    expect(clearSession).not.toHaveBeenCalled();
  });

  /**
   * @given A Company mutation gets a valid unauthorized refusal.
   * @when The executor handles the response.
   * @then It clears the bound generation after a single request and skips refresh.
   * @reviewed 7931cccaa0f5de10fa47e14b
   */
  it("clears the matching generation after a validated mutation refusal without replaying it", async () => {
    const refresh = vi.fn();
    const clearSession = vi.fn();
    const client = createAudienceClient({
      audience: "company",
      getAccessToken: () => "company-token",
      getRefreshToken: () => "company-refresh",
      takeLatestTokens: () => heldTokens("company-token", "company-refresh"),
      getSessionGeneration: () => "generation",
      refresh,
      updateTokens: vi.fn(),
      clearSession,
    });
    const fetchMock = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            type: "about:blank",
            title: "Unauthorized",
            status: 401,
            detail: "internal-canary",
            instance: "/request",
            traceId: "a".repeat(32),
          }),
          { status: 401 },
        ),
    );
    vi.stubGlobal("fetch", fetchMock);
    await expect(executeOperationRequest(client, logout, {})).rejects.toThrow(
      "The request could not be completed.",
    );
    expect(fetchMock).toHaveBeenCalledOnce();
    expect(refresh).not.toHaveBeenCalled();
    expect(clearSession).toHaveBeenCalledOnce();
  });
  /**
   * @given A Company user calls the generated logout operation.
   * @when The endpoint returns an empty 204 response.
   * @then The executor sends POST with the Company token and resolves to undefined.
   */
  it("sends the canonical method and audience token and accepts a bodyless response", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (request: Request) => {
        expect(new URL(request.url).pathname).toBe("/api/v1/company/auth/logout");
        expect(request.method).toBe("POST");
        expect(request.headers.get("Authorization")).toBe("Bearer company-token");
        return new Response(null, { status: 204 });
      }),
    );
    await expect(executeOperationRequest(companyClient(), logout, {})).resolves.toBeUndefined();
  });

  /**
   * @given A Company client is given the Platform logout operation.
   * @when The executor checks the audience.
   * @then It rejects without calling fetch.
   */
  it("rejects a foreign operation before sending credentials", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    await expect(
      executeOperationRequest(companyClient(), platformLogout, {}),
    ).rejects.toBeInstanceOf(ContractViolation);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
