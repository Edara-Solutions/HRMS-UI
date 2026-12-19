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

import { usePlatformSession } from "@/shared/auth";

import { platformSessionFixture } from "../../../test/audience-fixtures";
import {
  diagnosticCatalogueBody,
  diagnosticPreviewBody,
  diagnosticReceiptBody,
} from "../../../test/email-diagnostics-fixtures";
import { json, problem, stubNetwork } from "../../../test/network-fixtures";
import { ContractViolation } from "../contracts/contract-runtime";
import {
  accessSessionOperations,
  delegatedCompanyOperations as operations,
} from "../operations/access-session-operations";
import { AudienceSessionChanged } from "./audience-operation";
import { delegatedQueryKey, requestDelegatedOperation } from "./delegated-operation";
import { executeOperationRequest, OperationRefusal } from "./operation-request";
import { delegatedApiClient, platformApiClient } from "./platform-client";

const sessionPublicId = "3f0f7a52-5d5b-4b8e-9d7e-7c3e8b1f2a10";
const readiness = { items: [] };

beforeEach(() => usePlatformSession.getState().setSession(platformSessionFixture()));
afterEach(() => {
  usePlatformSession.getState().clearSession();
});

describe("delegated Company operations", () => {
  /**
   * @given Four generated diagnostics accept delegated access.
   * @when The caller sends each one with a live Platform session.
   * @then The requests use the expected methods, session path, Platform token and payloads.
   */
  it("sends all four diagnostics with exact Platform token, method, fixed session and closed input", async () => {
    const root = `/api/v1/platform/access-sessions/${sessionPublicId}/email-diagnostics`;
    const requestId = "77777777-7777-4777-8777-777777777777";
    const body = { requestId, emailTypeKey: "employee-invitation", locale: "en" };
    const requests = stubNetwork({
      [`GET ${root}/types`]: () => json(diagnosticCatalogueBody()),
      [`GET ${root}/types/employee-invitation/preview`]: () => json(diagnosticPreviewBody()),
      [`POST ${root}/test-sends`]: () => json(diagnosticReceiptBody(requestId), 202),
      [`GET ${root}/test-sends/${requestId}`]: () => json(diagnosticReceiptBody(requestId)),
    });
    const params = { sessionPublicId };
    await requestDelegatedOperation(operations.diagnosticTypes, { params });
    await requestDelegatedOperation(operations.diagnosticPreview, {
      params: { ...params, key: "employee-invitation" },
      query: { locale: "en" },
    });
    await requestDelegatedOperation(operations.diagnosticSend, { params, body });
    await requestDelegatedOperation(operations.diagnosticResult, {
      params: { ...params, requestId },
    });
    expect(requests.map((request) => request.key)).toEqual([
      `GET ${root}/types`,
      `GET ${root}/types/employee-invitation/preview`,
      `POST ${root}/test-sends`,
      `GET ${root}/test-sends/${requestId}`,
    ]);
    expect(requests.every((request) => request.authorization === "Bearer access-canary")).toBe(
      true,
    );
    expect(requests[2].body).toEqual(body);
  });

  /**
   * @given A diagnostic operation requires delegated access.
   * @when A direct Platform client tries to call it.
   * @then The client rejects the operation before making a network request.
   * @reviewed 27c4b9f44bd8af1a43e66f7d
   */
  it.each([
    ["types", operations.diagnosticTypes],
    ["preview", operations.diagnosticPreview],
    ["send", operations.diagnosticSend],
    ["result", operations.diagnosticResult],
  ] as const)(
    "rejects a direct Platform client for diagnostic %s before sending",
    async (_name, operation) => {
      const requests = stubNetwork({});
      await expect(
        executeOperationRequest(platformApiClient, operation, {}),
      ).rejects.toBeInstanceOf(ContractViolation);
      expect(requests).toEqual([]);
    },
  );

  /**
   * @given A Platform operator has a live session.
   * @when The operator calls a delegated diagnostic.
   * @then The request carries the Platform sign-in token.
   */
  it("sends through the delegated client with the Platform sign-in token", async () => {
    const requests = stubNetwork({
      [`GET /api/v1/platform/access-sessions/${sessionPublicId}/email-diagnostics/types`]: () =>
        json(readiness),
    });
    await expect(
      requestDelegatedOperation(operations.diagnosticTypes, { params: { sessionPublicId } }),
    ).resolves.toEqual(readiness);
    expect(requests).toEqual([
      {
        key: `GET /api/v1/platform/access-sessions/${sessionPublicId}/email-diagnostics/types`,
        authorization: "Bearer access-canary",
        body: undefined,
      },
    ]);
  });

  /**
   * @given Direct Platform and delegated operations use separate clients.
   * @when Each client receives the other audience's operation.
   * @then Neither client sends a request.
   */
  it("keeps the delegated and direct Platform clients from crossing audiences", async () => {
    const requests = stubNetwork({});
    const input = { params: { sessionPublicId } };
    await expect(
      executeOperationRequest(platformApiClient, operations.diagnosticTypes, input),
    ).rejects.toBeInstanceOf(ContractViolation);
    await expect(
      executeOperationRequest(delegatedApiClient, accessSessionOperations.session, input),
    ).rejects.toBeInstanceOf(ContractViolation);
    expect(requests).toEqual([]);
  });

  /**
   * @given A caller supplies an invalid Access Session ID.
   * @when The wrapper parses the delegated diagnostic inputs.
   * @then It rejects the inputs before sending.
   */
  it("refuses a malformed session identifier before any request", async () => {
    const requests = stubNetwork({});
    await expect(
      requestDelegatedOperation(operations.diagnosticTypes, {
        params: { sessionPublicId: "../users" },
      }),
    ).rejects.toBeInstanceOf(ContractViolation);
    expect(requests).toEqual([]);
  });

  /**
   * @given An Access Session is inactive.
   * @when The API refuses a delegated request with status 403.
   * @then The refusal retains the delegated audience and status while omitting raw detail.
   */
  it("keeps an inactive session refusal distinct and free of backend text", async () => {
    stubNetwork({
      [`GET /api/v1/platform/access-sessions/${sessionPublicId}/email-diagnostics/types`]: () =>
        problem(403, { code: "ACCESS_SESSION_INACTIVE" }),
    });
    const refusal = await requestDelegatedOperation(operations.diagnosticTypes, {
      params: { sessionPublicId },
    }).catch((error: unknown) => error);
    expect(refusal).toBeInstanceOf(OperationRefusal);
    expect(refusal).toMatchObject({ status: 403, audience: "delegated" });
    expect(JSON.stringify(refusal)).not.toContain("canary");
  });

  /**
   * @given A delegated response is pending for the current Platform user.
   * @when The Platform identity changes first.
   * @then The transport rejects the stale response.
   */
  it("drops a response that settles after the Platform identity was replaced", async () => {
    stubNetwork({
      [`GET /api/v1/platform/access-sessions/${sessionPublicId}/email-diagnostics/types`]: () => {
        usePlatformSession
          .getState()
          .setSession(platformSessionFixture({ publicId: "5c7f0f4e-2b5d-4d51-9a55-0d3b1f6a7c21" }));
        return json(readiness);
      },
    });
    await expect(
      requestDelegatedOperation(operations.diagnosticTypes, { params: { sessionPublicId } }),
    ).rejects.toBeInstanceOf(AudienceSessionChanged);
  });

  /**
   * @given A cache contains delegated work for a Platform operator.
   * @when The wrapper builds the operation key and its prefix.
   * @then Both include the operator and Access Session while omitting credentials.
   * @reviewed e282c6425d869d6c90f0b0e3
   */
  it("roots cache keys at the delegated audience, operator and Access Session", () => {
    const key = delegatedQueryKey("operator", sessionPublicId, operations.auditTrail, "1");
    expect(key).toEqual([
      "platform-delegated",
      "operator",
      sessionPublicId,
      operations.auditTrail.key,
      "1",
    ]);
    expect(delegatedQueryKey("operator", sessionPublicId)).toEqual<unknown>(key.slice(0, 3));
    expect(JSON.stringify(key)).not.toMatch(/access-canary|refresh-canary/);
  });
});
