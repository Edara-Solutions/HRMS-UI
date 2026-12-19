// @vitest-environment node

import { afterEach, describe, expect, it, vi } from "bun:test";

import { operation, responseSchemas } from "@/generated/public/get-api-v1-public-plans";
import { useCompanySession as useAuthStore, usePlatformSession } from "@/shared/auth";

import { companySessionFixture, platformSessionFixture } from "../../../test/audience-fixtures";
import { executePublicRequest } from "./public-api";

afterEach(() => {
  vi.unstubAllGlobals();
  useAuthStore.setState({ session: null, status: "anonymous" });
  usePlatformSession.setState({ session: null, status: "anonymous" });
});

describe("publicApi", () => {
  /**
   * @given A public plans operation needs no user session.
   * @when The client sends the request.
   * @then It omits credentials and the Authorization header.
   * @reviewed 808988f75bcab5dbbcf5f3ad
   */
  it("never sends credentials or an Authorization header", async () => {
    // Bun's Request always reports credentials "include", so the effective value cannot be read
    // back from the request ky sends; record the credentials ky asked the Request to be built with.
    const requestedCredentials: Array<RequestCredentials | undefined> = [];
    class CredentialRecordingRequest extends Request {
      constructor(input: RequestInfo | URL, init?: RequestInit) {
        super(input, init);
        requestedCredentials.push(init?.credentials);
      }
    }
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const request = input instanceof Request ? input : new Request(input, init);
      expect(request.headers.has("Authorization")).toBe(false);
      return new Response(JSON.stringify({ data: [] }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });
    vi.stubGlobal("Request", CredentialRecordingRequest);
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      executePublicRequest({
        operation,
        request: { query: {} },
        responseSchema: responseSchemas["200"],
      }),
    ).resolves.toEqual({ data: [] });
    expect(fetchMock).toHaveBeenCalledOnce();
    expect(requestedCredentials).toContain("omit");
  });

  /**
   * @given Company and Platform sessions are established.
   * @when The public plans endpoint returns a 401.
   * @then The caller gets a failure after one request and both sessions survive.
   */
  it("does not refresh, clear a session, or redirect after a 401", async () => {
    const session = companySessionFixture();
    const platform = platformSessionFixture();
    usePlatformSession.setState({ session: platform, status: "authenticated" });
    useAuthStore.setState({ session, status: "authenticated" });
    const fetchMock = vi.fn(
      async () => new Response(JSON.stringify({ message: "unauthorized" }), { status: 401 }),
    );
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      executePublicRequest({
        operation,
        request: { query: {} },
        responseSchema: responseSchemas["200"],
      }),
    ).rejects.toThrow();
    expect(fetchMock).toHaveBeenCalledOnce();
    expect(useAuthStore.getState().session).toBe(session);
    expect(usePlatformSession.getState().session).toBe(platform);
  });
});
