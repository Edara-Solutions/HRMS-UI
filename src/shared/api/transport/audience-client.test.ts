import { afterEach, describe, expect, it, vi } from "bun:test";

import { createAudienceClient } from "./audience-client";

afterEach(() => {
  vi.unstubAllGlobals();
  Reflect.deleteProperty(navigator, "locks");
});

/** One tab on its own: what storage holds is what the tab holds. */
const heldTokens = (accessToken: string, refreshToken: string) => ({
  accessToken,
  refreshToken,
  sessionId: "session",
  expiresIn: 900,
  mustChangePassword: false,
});

function clientFixture() {
  const refresh = vi.fn(async () => ({
    accessToken: "rotated",
    refreshToken: "rotated-refresh",
    sessionId: "session",
    expiresIn: 900,
    mustChangePassword: false,
  }));
  const clearSession = vi.fn();
  const updateTokens = vi.fn();
  const client = createAudienceClient({
    audience: "company",
    getAccessToken: () => "company-token",
    getRefreshToken: () => "refresh",
    takeLatestTokens: () => heldTokens("company-token", "refresh"),
    getSessionGeneration: () => "generation",
    refresh,
    clearSession,
    updateTokens,
  });
  return { client, refresh, clearSession, updateTokens };
}

describe("audience-bound transport", () => {
  /**
   * @given A Company request is unauthorized and rotation requires a password change.
   * @when The client processes the refusal.
   * @then The original request runs once.
   * @reviewed 4193d9964cdd2f92c57bdf8b
   */
  it("does not replay protected work after rotation reports a forced password change", async () => {
    let accessToken = "old-access";
    let refreshToken = "old-refresh";
    const fetchMock = vi.fn(async () => new Response(null, { status: 401 }));
    vi.stubGlobal("fetch", fetchMock);
    const client = createAudienceClient({
      audience: "company",
      getAccessToken: () => accessToken,
      getRefreshToken: () => refreshToken,
      takeLatestTokens: () => heldTokens(accessToken, refreshToken),
      getSessionGeneration: () => "generation",
      refresh: async () => ({
        accessToken: "rotated",
        refreshToken: "rotated-refresh",
        sessionId: "session",
        expiresIn: 900,
        mustChangePassword: true,
      }),
      updateTokens: (tokens) => {
        accessToken = tokens.accessToken;
        refreshToken = tokens.refreshToken;
      },
      clearSession: vi.fn(),
    });
    await expect(client.get("api/v1/company/me/profile")).rejects.toThrow();
    expect(fetchMock).toHaveBeenCalledOnce();
  });
  /**
   * @given An authenticated read receives two unauthorized responses.
   * @when The client retries once after rotation.
   * @then It clears the bound session and surfaces the refusal.
   * @reviewed 03a51fbbf52eadc7e95df534
   */
  it("clears only the bound session when a replay remains unauthorized", async () => {
    let accessToken = "company-token";
    let refreshToken = "refresh";
    const clearSession = vi.fn();
    const fetchMock = vi.fn(async () => new Response(null, { status: 401 }));
    vi.stubGlobal("fetch", fetchMock);
    const client = createAudienceClient({
      audience: "company",
      getAccessToken: () => accessToken,
      getRefreshToken: () => refreshToken,
      takeLatestTokens: () => heldTokens(accessToken, refreshToken),
      getSessionGeneration: () => "generation",
      refresh: async () => ({
        accessToken: "rotated",
        refreshToken: "rotated-refresh",
        sessionId: "session",
        expiresIn: 900,
        mustChangePassword: false,
      }),
      updateTokens: (tokens) => {
        accessToken = tokens.accessToken;
        refreshToken = tokens.refreshToken;
      },
      clearSession,
    });
    await expect(client.get("api/v1/company/me")).rejects.toThrow();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(clearSession).toHaveBeenCalledOnce();
  });
  /**
   * @given A read was sent just before another tab renewed the session.
   * @when Its refusal arrives after this tab took over the new tokens.
   * @then The read runs again with them and nothing is renewed twice.
   */
  it("replays a read whose tokens another tab renewed while it was on its way", async () => {
    let held = heldTokens("expired", "first-refresh");
    vi.stubGlobal(
      "fetch",
      vi.fn(async (request: Request) => {
        if (request.headers.get("Authorization") === "Bearer renewed") return new Response("{}");
        held = heldTokens("renewed", "second-refresh");
        return new Response(null, { status: 401 });
      }),
    );
    const refresh = vi.fn();
    const client = createAudienceClient({
      audience: "company",
      getAccessToken: () => held.accessToken,
      getRefreshToken: () => held.refreshToken,
      takeLatestTokens: () => held,
      getSessionGeneration: () => "generation",
      refresh,
      updateTokens: vi.fn(),
      clearSession: vi.fn(),
    });

    const response = await client.get("api/v1/company/me");

    expect(response.status).toBe(200);
    expect(refresh).not.toHaveBeenCalled();
  });
  /**
   * @given A read finds its token expired.
   * @when Another tab has signed out by the time this one may renew.
   * @then No refresh token is sent and the read ends unauthorized.
   */
  it("does not renew a session that another tab has signed out of", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(null, { status: 401 })),
    );
    const refresh = vi.fn();
    const client = createAudienceClient({
      audience: "company",
      getAccessToken: () => "expired",
      getRefreshToken: () => "refresh",
      takeLatestTokens: () => null,
      getSessionGeneration: () => "generation",
      refresh,
      updateTokens: vi.fn(),
      clearSession: vi.fn(),
    });

    const response = await client.get("api/v1/company/me", { throwHttpErrors: false });

    expect(response.status).toBe(401);
    expect(refresh).not.toHaveBeenCalled();
  });
  /**
   * @given Two tabs hold the same expired tokens.
   * @when Both find out at the same moment.
   * @then One renews, the other uses its result, and the refresh token is sent only once.
   */
  it("renews once for several tabs and never sends a refresh token twice", async () => {
    const queues = new Map<string, Promise<unknown>>();
    Object.defineProperty(navigator, "locks", {
      configurable: true,
      value: {
        request: (name: string, work: () => Promise<unknown>) => {
          const turn = (queues.get(name) ?? Promise.resolve()).then(work);
          queues.set(
            name,
            turn.catch(() => {}),
          );
          return turn;
        },
      },
    });
    const session = (accessToken: string, refreshToken: string) => ({
      accessToken,
      refreshToken,
      sessionId: "session",
      expiresIn: 900,
      mustChangePassword: false,
    });
    let stored = session("expired", "first-refresh");
    const refresh = vi.fn(async (refreshToken: string) =>
      session("renewed", `after-${refreshToken}`),
    );
    const clearSession = vi.fn();
    vi.stubGlobal(
      "fetch",
      vi.fn(async (request: Request) =>
        request.headers.get("Authorization") === "Bearer renewed"
          ? new Response("{}")
          : new Response(null, { status: 401 }),
      ),
    );

    /** Each tab holds its own copy, which only catches up when it reads storage. */
    function openTab() {
      let held = stored;
      return createAudienceClient({
        audience: "company",
        getAccessToken: () => held.accessToken,
        getRefreshToken: () => held.refreshToken,
        takeLatestTokens: () => (held = stored),
        getSessionGeneration: () => "generation",
        refresh,
        updateTokens: (tokens) => {
          held = { ...held, ...tokens };
          stored = held;
        },
        clearSession,
      });
    }

    const responses = await Promise.all(
      [openTab(), openTab()].map((tab) => tab.get("api/v1/company/me/profile")),
    );

    expect(responses.map((response) => response.status)).toEqual([200, 200]);
    expect(refresh.mock.calls).toEqual([["first-refresh"]]);
    expect(clearSession).not.toHaveBeenCalled();
  });
  /**
   * @given Two reads use the same expired Company token.
   * @when They both receive unauthorized responses.
   * @then One rotation serves both successful replays.
   * @reviewed de3e2554ccefc0f1f4e59918
   */
  it("shares one rotation and replays both concurrent reads once", async () => {
    let accessToken = "company-token";
    let refreshToken = "refresh";
    const refresh = vi.fn(async () => ({
      accessToken: "rotated",
      refreshToken: "rotated-refresh",
      sessionId: "session",
      expiresIn: 900,
      mustChangePassword: false,
    }));
    const requests: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (request: Request) => {
        const bearer = request.headers.get("Authorization") ?? "";
        requests.push(bearer);
        return new Response(bearer === "Bearer rotated" ? "{}" : null, {
          status: bearer === "Bearer rotated" ? 200 : 401,
        });
      }),
    );
    const client = createAudienceClient({
      audience: "company",
      getAccessToken: () => accessToken,
      getRefreshToken: () => refreshToken,
      takeLatestTokens: () => heldTokens(accessToken, refreshToken),
      getSessionGeneration: () => "company-generation",
      refresh,
      clearSession: vi.fn(),
      updateTokens: (tokens) => {
        accessToken = tokens.accessToken;
        refreshToken = tokens.refreshToken;
      },
    });
    const results = await Promise.allSettled([
      client.get("api/v1/company/me"),
      client.get("api/v1/company/me/profile"),
    ]);
    expect(results.map((result) => result.status)).toEqual(["fulfilled", "fulfilled"]);
    expect(refresh).toHaveBeenCalledOnce();
    expect(requests).toEqual([
      "Bearer company-token",
      "Bearer company-token",
      "Bearer rotated",
      "Bearer rotated",
    ]);
  });
  /**
   * @given A user has an established Company session.
   * @when Transient credential validation returns unauthorized.
   * @then The client leaves the established session unrefreshed.
   */
  it("does not refresh an established session for transient credential validation", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(null, { status: 401 })),
    );
    const { client, refresh } = clientFixture();
    await expect(
      client.get("api/v1/company/me", { headers: { Authorization: "Bearer transient" } }),
    ).rejects.toThrow();
    expect(refresh).not.toHaveBeenCalled();
  });

  /**
   * @given A session changes while a request is pending.
   * @when The old request returns unauthorized.
   * @then The client surfaces the response without refreshing the replacement.
   * @reviewed 08c01e6262a42e6d113a62da
   */
  it("does not refresh a replacement session after an old request returns unauthorized", async () => {
    let accessToken = "old-access";
    let resolveResponse: (response: Response) => void = () => {};
    const response = new Promise<Response>((resolve) => {
      resolveResponse = resolve;
    });
    vi.stubGlobal(
      "fetch",
      vi.fn(() => response),
    );
    const refresh = vi.fn();
    const client = createAudienceClient({
      audience: "company",
      getAccessToken: () => accessToken,
      getRefreshToken: () => "new-refresh",
      takeLatestTokens: () => heldTokens(accessToken, "new-refresh"),
      getSessionGeneration: () => "generation",
      refresh,
      updateTokens: vi.fn(),
      clearSession: vi.fn(),
    });
    const request = client.get("api/v1/company/me");
    const result = expect(request).rejects.toThrow();
    await vi.waitFor(() => expect(fetch).toHaveBeenCalledOnce());
    accessToken = "replacement-access";
    resolveResponse(new Response(null, { status: 401 }));
    await result;
    expect(refresh).not.toHaveBeenCalled();
  });
  /**
   * @given A Company client receives a Platform path.
   * @when The caller attempts the request.
   * @then The audience mismatch stops it before fetch.
   */
  it("rejects a foreign audience before sending any token", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const { client } = clientFixture();
    await expect(client.get("api/v1/platform/me")).rejects.toThrow("Request audience mismatch");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  /**
   * @given A mutation receives an unauthorized response.
   * @when The client handles the refusal.
   * @then The request is sent once.
   */
  it("does not replay a mutation on unauthorized response", async () => {
    const fetchMock = vi.fn(async () => new Response(null, { status: 401 }));
    vi.stubGlobal("fetch", fetchMock);
    const { client, refresh } = clientFixture();
    await expect(client.post("api/v1/company/me/password", { json: {} })).rejects.toThrow();
    expect(fetchMock).toHaveBeenCalledOnce();
    expect(refresh).not.toHaveBeenCalled();
  });

  /**
   * @given A client already has an access token.
   * @when The caller requests an auth endpoint.
   * @then The request omits the established token.
   */
  it("keeps auth requests free of established bearer tokens", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (request: Request) => {
        expect(request.headers.has("Authorization")).toBe(false);
        return new Response("{}", { status: 200 });
      }),
    );
    await clientFixture().client.post("api/v1/company/auth/login", { json: {} });
  });
});
