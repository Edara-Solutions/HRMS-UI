import "../../../test/operation-request-mock";

import { afterEach, beforeEach, describe, expect, it, vi } from "bun:test";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";

import { useCompanySession } from "@/shared/auth";

import { companySessionFixture } from "../../../test/audience-fixtures";
import { problemBody } from "../../../test/operation-fakes";
import { operationNetwork } from "../../../test/operation-request-mock";
import { companyAccessPolicyQuery } from "../transport/company-operation";
import { useCompanyAccess } from "./company-access";

const POLICY = "GET /api/v1/company/access-policy";
const write = "POST /api/v1/company/shift-assignments/bulk";
const assigns = "company-shifts:assign";

beforeEach(() => {
  operationNetwork.install();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  useCompanySession.getState().clearSession();
});

function access(user: Parameters<typeof companySessionFixture>[0]) {
  useCompanySession.getState().setSession(companySessionFixture(user));
  const queries = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const { result } = renderHook(useCompanyAccess, {
    wrapper: ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={queries}>{children}</QueryClientProvider>
    ),
  });
  return {
    queries,
    get current() {
      return result.current;
    },
  };
}

describe("Company access of someone who may not read the access mode", () => {
  /**
   * @given Permission to assign, and none to read the access policy.
   * @when Access is projected.
   * @then Assigning is open, the server deciding, and the policy is not asked for.
   */
  it("may try, without reading the policy", () => {
    const result = access({ permissions: [assigns] });

    expect(result.current.availability(write)).toEqual({ state: "enabled" });
    expect(operationNetwork.current.count(POLICY)).toBe(0);
  });

  /**
   * @given A refusal that named a restricted mode.
   * @when It is recorded, and a minute passes.
   * @then The restriction holds meanwhile and is then forgotten, since nothing could re-read it.
   */
  it.each(["READ_ONLY", "BLOCKED"] as const)(
    "holds a refused %s mode for a while",
    async (mode) => {
      vi.useFakeTimers();
      const result = access({ permissions: [assigns] });

      await act(() => result.current.recordRefusedMode(mode));
      act(() => void vi.advanceTimersByTime(59_000));

      expect(result.current.policy?.mode).toBe(mode);
      expect(result.current.availability(write)).toMatchObject({ state: "disabled" });

      act(() => void vi.advanceTimersByTime(2_000));

      expect(result.current.policy).toBeUndefined();
      expect(result.current.availability(write)).toEqual({ state: "enabled" });
    },
  );
});

describe("A refused mode that nothing can re-read", () => {
  /**
   * @given A refused mode recorded, and the clock then set back.
   * @when Its minute of timers passes.
   * @then It is forgotten all the same.
   */
  it("is forgotten whatever the clock says", async () => {
    vi.useFakeTimers();
    const result = access({ permissions: [assigns] });
    await act(() => result.current.recordRefusedMode("READ_ONLY"));

    vi.setSystemTime(new Date(Date.now() - 3_600_000));
    act(() => void vi.advanceTimersByTime(61_000));

    expect(result.current.policy).toBeUndefined();
  });

  /**
   * @given A refused mode, and a second refusal half a minute on.
   * @when The first one's minute ends, and then the second one's.
   * @then The second is held for its own minute.
   */
  it("gives a later refusal its own minute", async () => {
    vi.useFakeTimers();
    const result = access({ permissions: [assigns] });
    await act(() => result.current.recordRefusedMode("READ_ONLY"));
    act(() => void vi.advanceTimersByTime(30_000));
    await act(() => result.current.recordRefusedMode("FROZEN"));

    act(() => void vi.advanceTimersByTime(31_000));
    expect(result.current.policy?.mode).toBe("FROZEN");

    act(() => void vi.advanceTimersByTime(30_000));
    expect(result.current.policy).toBeUndefined();
  });
});

describe("Company access of someone who may read the access mode", () => {
  /**
   * @given The right to read the policy, as a permission or as Owner.
   * @when The read is under way and then fails.
   * @then Writes stay blocked as unverified.
   */
  it.each([
    ["a reader", { permissions: [assigns, "company-access-policies:read"] }],
    ["an Owner", { permissions: [], isOwner: true }],
  ] as const)("keeps %s blocked until the mode is known", async (_who, user) => {
    operationNetwork.current.on(POLICY, () => ({ status: 500, body: problemBody(500) }));
    const result = access({ ...user, permissions: [...user.permissions] });
    const unverified = { state: "disabled", reason: "access-unverified" } as const;

    expect(result.current.availability(write)).toEqual(unverified);
    const { queryKey } = companyAccessPolicyQuery(result.current.user?.publicId ?? "");
    await waitFor(() => expect(result.queries.getQueryState(queryKey)?.status).toBe("error"));
    expect(result.current.availability(write)).toEqual(unverified);
  });
});
