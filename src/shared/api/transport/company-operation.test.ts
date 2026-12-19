// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "bun:test";

vi.hoisted(() => {
  const storage = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => storage.set(key, value),
    removeItem: (key: string) => storage.delete(key),
  });
});

import { useCompanySession } from "@/shared/auth";

import { companySessionFixture } from "../../../test/audience-fixtures";
import { json, stubNetwork } from "../../../test/network-fixtures";
import { ContractViolation } from "../contracts/contract-runtime";
import { companyOrganizationOperations as operations } from "../operations/company-organization-operations";
import { AudienceSessionChanged } from "./audience-operation";
import {
  companyOverviewQuery,
  companyQueryKey,
  companyReadQuery,
  requestCompanyOperation,
} from "./company-operation";

const registry = {
  publicId: "8a9c1c8e-6a51-4c5f-9f0d-8b6b5d1b2c3d",
  companyCode: "EDARA",
  name: "Edara Labs",
  logo: null,
  website: null,
  country: "EG",
  lifecycleStatus: "ONBOARDING",
  activatedAt: null,
};

beforeEach(() => useCompanySession.getState().setSession(companySessionFixture()));
afterEach(() => {
  useCompanySession.getState().clearSession();
});

describe("session-scoped Company operations", () => {
  /**
   * @given A Company user has a live session.
   * @when The Company transport reads the profile.
   * @then The request uses the session token and omits an explicit Company identifier.
   * @reviewed e3adf2f4d2edf4e9e548c1e7
   */
  it("reads through the Company client with the session token and no Company identifier", async () => {
    const requests = stubNetwork({ "GET /api/v1/company/registry": () => json(registry) });
    await expect(requestCompanyOperation(operations.registry, {})).resolves.toEqual<unknown>(
      registry,
    );
    expect(requests).toEqual([
      {
        key: "GET /api/v1/company/registry",
        authorization: "Bearer access-canary",
        body: undefined,
      },
    ]);
  });

  /**
   * @given A Company query needs an identity-scoped cache key.
   * @when The wrapper builds that key.
   * @then It includes the audience and identity without session credentials.
   * @reviewed fe6a0d95de34da1cb428eb7a
   */
  it("roots cache keys at audience and identity, never at a token or Company ID", () => {
    const user = companySessionFixture().user;
    const key = companyReadQuery(user.publicId, operations.registry).queryKey;
    expect(key).toEqual<unknown>(["company", user.publicId, "GET /api/v1/company/registry"]);
    expect(JSON.stringify(key)).not.toMatch(/access-canary|refresh-canary/);
    expect(JSON.stringify(key)).not.toContain(user.companyPublicId);
    expect(companyQueryKey("other-user", operations.registry)).not.toEqual(key);
  });

  /**
   * @given A read is pending for the initial Company identity.
   * @when The identity changes before the response arrives.
   * @then The wrapper rejects the old response.
   */
  it("drops a response that settles after the identity was replaced", async () => {
    stubNetwork({
      "GET /api/v1/company/registry": () => {
        useCompanySession
          .getState()
          .setSession(companySessionFixture({ publicId: "5c7f0f4e-2b5d-4d51-9a55-0d3b1f6a7c21" }));
        return json(registry);
      },
    });
    await expect(requestCompanyOperation(operations.registry, {})).rejects.toBeInstanceOf(
      AudienceSessionChanged,
    );
  });

  /**
   * @given There is no live Company session.
   * @when The caller tries to read through the Company transport.
   * @then The transport rejects the call before sending.
   */
  it("refuses to send without a live session", async () => {
    useCompanySession.getState().clearSession();
    const requests = stubNetwork({});
    await expect(requestCompanyOperation(operations.registry, {})).rejects.toBeInstanceOf(
      AudienceSessionChanged,
    );
    expect(requests).toEqual([]);
  });

  /**
   * @given A Company response includes an undeclared field.
   * @when The wrapper validates the response.
   * @then It raises a contract violation.
   */
  it("rejects an undeclared field as a contract violation instead of rendering it", async () => {
    stubNetwork({
      "GET /api/v1/company/registry": () => json({ ...registry, internalId: 7 }),
    });
    await expect(requestCompanyOperation(operations.registry, {})).rejects.toBeInstanceOf(
      ContractViolation,
    );
  });

  /**
   * @given Company overview accepts an optional include parameter.
   * @when The caller requests an overview variant.
   * @then The generated operation formats and parses the request and response.
   * @reviewed 090485e74855d32509f0d5da
   */
  it.each([
    [undefined, ""],
    ["recentActivity", "?include=recentActivity"],
  ] as const)(
    "reads the overview with include=%s through the contract",
    async (include, search) => {
      const urls: string[] = [];
      stubNetwork({
        "GET /api/v1/company/overview": (request) => {
          urls.push(new URL(request.url).search);
          return json({});
        },
      });
      const query = companyOverviewQuery("11111111-1111-4111-8111-111111111111", include);
      await expect(
        query.queryFn?.({ signal: new AbortController().signal } as never),
      ).resolves.toEqual({});
      expect(urls).toEqual([search]);
    },
  );
});
