import { afterEach, beforeEach, describe, expect, it, vi } from "bun:test";

import { companySessionFixture } from "../../test/audience-fixtures";
import { operationNetwork } from "../../test/operation-request-mock";
import { enterSupportAccess } from "../company-auth";
import { endSupportAccess, useCompanySession } from "./company-session";

const storageKey = "hrms-company-session:v1";
const accessSessionPublicId = "3f0f7a52-5d5b-4b8e-9d7e-7c3e8b1f2a10";
const assign = vi.fn();

function delegateSession(sessionId = accessSessionPublicId) {
  return companySessionFixture({
    delegation: {
      accessSessionPublicId: sessionId,
      companyName: "Acme Company",
      reason: "SUPPORT_REQUEST",
      scope: "READ",
      expiresAt: "2030-01-01T00:00:00.000Z",
    },
  });
}

function writeFromAnotherTab(session: ReturnType<typeof companySessionFixture> | null) {
  const newValue = JSON.stringify({
    version: 1,
    state: {
      audience: "company",
      generation: crypto.randomUUID(),
      eventKind: session ? "replacement" : "logout",
      session,
    },
  });
  localStorage.setItem(storageKey, newValue);
  window.dispatchEvent(
    new StorageEvent("storage", { key: storageKey, newValue, storageArea: localStorage }),
  );
}

function openAt(pathname: string) {
  vi.stubGlobal("location", { ...window.location, pathname, assign });
}

beforeEach(() => {
  assign.mockClear();
  useCompanySession.getState().clearSession();
  openAt("/company/profile");
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  useCompanySession.getState().clearSession();
  localStorage.clear();
});

describe("Company session ended from another tab", () => {
  /**
   * @given A support user has a delegated Company tab open.
   * @when Another tab ends the Company session.
   * @then The tab clears its identity and returns to the corresponding Platform access session.
   */
  it("returns an open support portal tab to its access session", () => {
    useCompanySession.getState().setSession(delegateSession());

    writeFromAnotherTab(null);

    expect(useCompanySession.getState().session).toBeNull();
    expect(assign).toHaveBeenCalledTimes(1);
    expect(assign).toHaveBeenCalledWith(`/platform/access-sessions/${accessSessionPublicId}`);
  });

  /**
   * @given An ordinary employee has a Company tab open.
   * @when Another tab signs out.
   * @then The tab becomes anonymous without redirecting to a support session.
   */
  it("keeps the sign-in prompt for an ordinary Company member", () => {
    useCompanySession.getState().setSession(companySessionFixture());

    writeFromAnotherTab(null);

    expect(useCompanySession.getState().session).toBeNull();
    expect(useCompanySession.getState().status).toBe("anonymous");
    expect(assign).not.toHaveBeenCalled();
  });

  /**
   * @given A previous delegated session has ended.
   * @when An ordinary employee signs in and later signs out.
   * @then The old delegation does not trigger a redirect.
   */
  it("does not let an ended delegation redirect a later ordinary sign-in", () => {
    useCompanySession.getState().setSession(delegateSession());
    writeFromAnotherTab(null);
    assign.mockClear();

    writeFromAnotherTab(companySessionFixture());
    writeFromAnotherTab(null);

    expect(assign).not.toHaveBeenCalled();
  });

  /**
   * @given A delegated session contains an invalid access-session ID.
   * @when Another tab ends the session.
   * @then The app clears the session without navigating to the malformed address.
   */
  it("does not route on a malformed access session id", () => {
    useCompanySession.getState().setSession(delegateSession("//evil.example"));

    writeFromAnotherTab(null);

    expect(useCompanySession.getState().session).toBeNull();
    expect(assign).not.toHaveBeenCalled();
  });

  /**
   * @given A Platform page is open.
   * @when A Company session ends in another tab.
   * @then The Platform page stays in place.
   */
  it("leaves a Platform tab where it is", () => {
    openAt(`/platform/access-sessions/${accessSessionPublicId}`);
    useCompanySession.getState().setSession(delegateSession());

    writeFromAnotherTab(null);

    expect(assign).not.toHaveBeenCalled();
  });

  /**
   * @given A Company login page is already open.
   * @when The app receives a session-ended event.
   * @then The login page does not redirect.
   */
  it("leaves a Company sign-in page where it is", () => {
    openAt("/company/login");
    useCompanySession.getState().setSession(delegateSession());

    writeFromAnotherTab(null);

    expect(assign).not.toHaveBeenCalled();
  });

  /**
   * @given A support user is returning to delegated access.
   * @when The Company session changes during re-entry.
   * @then Subscribers never observe a temporary empty session.
   */
  it("never publishes an empty session while re-entering support access", async () => {
    const next = delegateSession();
    operationNetwork.install().on("GET /api/v1/company/me", () => ({
      status: 200,
      body: next.user,
    }));
    useCompanySession.getState().setSession(delegateSession());
    const writes = vi.spyOn(Storage.prototype, "setItem");

    await enterSupportAccess({
      accessToken: "next-token",
      expiresIn: 3600,
      sessionPublicId: accessSessionPublicId,
      companyPublicId: next.user.companyPublicId,
    });

    const published = writes.mock.calls
      .filter(([key]) => key === storageKey)
      .map(([, value]) => JSON.parse(value).state.session);
    expect(published.length).toBeGreaterThan(0);
    expect(published).not.toContain(null);
    expect(useCompanySession.getState().session?.accessToken).toBe("next-token");
  });

  /**
   * @given The current support session has a malformed access-session ID.
   * @when The user exits support in the same tab.
   * @then The app does not navigate using the invalid ID.
   */
  it("does not route a same-tab exit on a malformed access session id", () => {
    useCompanySession.getState().setSession(delegateSession("//evil.example"));

    endSupportAccess();

    expect(useCompanySession.getState().session).toBeNull();
    expect(assign).not.toHaveBeenCalled();
  });
});
