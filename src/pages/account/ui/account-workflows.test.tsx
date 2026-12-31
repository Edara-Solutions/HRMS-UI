import { afterEach, describe, expect, it, vi } from "bun:test";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";

import { OperationRefusal } from "@/shared/api";
import { useCompanySession } from "@/shared/auth";
import { companySelfSchemas } from "@/shared/company-self";
import { platformSelfSchemas } from "@/shared/platform-self";

import { companySessionFixture } from "../../../test/audience-fixtures";
import type { SelfService } from "../api/self-service";
import { OwnAssignmentHistory } from "./own-assignment-history";
import { OwnEmploymentHistory } from "./own-employment-history";
import { ProfileEditor } from "./profile-editor";
import { SessionList } from "./session-list";

vi.mock("@tanstack/react-router", async (original) => ({
  ...(await original<typeof import("@tanstack/react-router")>()),
  useNavigate: () => vi.fn(),
}));

const profile = {
  employeeCode: "EMP-1",
  phone: "+201000000000",
  level: null,
  hireDate: null,
  locale: "en",
  timezone: "UTC",
  photoUrl: null,
};
const row = {
  id: "a51718df-4ac1-4cbd-92fc-abc16b590c2b",
  clientType: "web" as const,
  deviceName: "My browser",
  ipAddress: "127.0.0.1",
  city: null,
  country: null,
  createdAt: "2026-09-27T00:00:00Z",
  lastUsedAt: "2026-09-27T00:00:00Z",
  isCurrent: true,
};

function companyService() {
  return {
    schemas: companySelfSchemas,
    readProfile: vi.fn().mockResolvedValue(profile),
    updateProfile: vi.fn().mockResolvedValue(profile),
    changeEmail: vi.fn().mockResolvedValue(undefined),
    readSessions: vi.fn().mockResolvedValue({
      items: [row],
      meta: { mode: "page", page: 1, pageSize: 20, totalItems: 1, totalPages: 1 },
    }),
    revokeSession: vi.fn().mockResolvedValue(undefined),
    readEmploymentHistory: vi.fn().mockResolvedValue({ items: [] }),
    readAssignmentHistory: vi.fn().mockResolvedValue({ items: [] }),
    address: {
      read: vi.fn().mockResolvedValue({ address: null }),
      save: vi.fn().mockResolvedValue({ address: null }),
      remove: vi.fn().mockResolvedValue(undefined),
    },
    canRevokeCurrent: true,
    signOut: vi.fn().mockResolvedValue({ remoteConfirmed: true }),
  } satisfies SelfService;
}

const otherRow = {
  ...row,
  id: "6f1d1c1e-2b8f-4e0a-9d43-6f2a3c9b7e10",
  deviceName: "Office laptop",
  isCurrent: false,
};

function sessionPage(items: Array<typeof row>) {
  return {
    items,
    meta: { mode: "page" as const, page: 1, pageSize: 20, totalItems: items.length, totalPages: 1 },
  };
}

function platformService() {
  return {
    ...companyService(),
    schemas: platformSelfSchemas,
    readEmploymentHistory: null,
    readAssignmentHistory: null,
    address: null,
    canRevokeCurrent: false,
  };
}

function listOtherSessionThenItsRemoval(
  readSessions: ReturnType<typeof companyService>["readSessions"],
) {
  readSessions
    .mockResolvedValueOnce(sessionPage([row, otherRow]))
    .mockResolvedValue(sessionPage([row]));
}

function refusal(audience: "company" | "platform", status: number) {
  return new OperationRefusal(
    {
      audience,
      key: `DELETE /api/v1/${audience}/me/sessions/{sessionId}`,
      parseResponse: () => undefined,
    },
    status,
    { detail: "internal canary" },
  );
}

async function confirmRevocation(trigger: HTMLElement) {
  fireEvent.click(trigger);
  fireEvent.click(
    within(screen.getByRole("dialog")).getByRole("button", { name: "Revoke session" }),
  );
}

const platformIdentity = { audience: "platform" as const, publicId: "platform-user" };

function renderWorkflow(children: ReactNode) {
  const queries = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={queries}>{children}</QueryClientProvider>);
  return queries;
}

const identity = { audience: "company" as const, publicId: "company-user" };

afterEach(() => {
  cleanup();
  useCompanySession.getState().clearSession();
});

describe("SELF profile workflow", () => {
  it("sends only changed fields and represents a nullable clear as null", async () => {
    const service = companyService();
    renderWorkflow(<ProfileEditor identity={identity} service={service} />);
    fireEvent.change(await screen.findByLabelText("Phone number"), { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(service.updateProfile).toHaveBeenCalledWith({ phone: null }));
  });

  it("keeps the draft while reconciling an ambiguous save before a manual retry", async () => {
    const service = companyService();
    service.updateProfile.mockRejectedValueOnce(new Error("network canary"));
    const queries = renderWorkflow(<ProfileEditor identity={identity} service={service} />);
    fireEvent.change(await screen.findByLabelText("Phone number"), {
      target: { value: "+201111111111" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(service.readProfile).toHaveBeenCalledTimes(2));
    expect(screen.getByLabelText("Phone number")).toHaveValue("+201111111111");
    expect(service.updateProfile).toHaveBeenCalledTimes(1);
    expect(screen.queryByText("network canary")).not.toBeInTheDocument();
    queries.clear();
  });
});

describe("SELF sessions workflow", () => {
  it("confirms Company revocation before calling the exact selected session", async () => {
    useCompanySession.getState().setSession(companySessionFixture());
    const service = companyService();
    renderWorkflow(<SessionList identity={identity} service={service} />);
    fireEvent.click(await screen.findByRole("button", { name: "Revoke session" }));
    expect(service.revokeSession).not.toHaveBeenCalled();
    fireEvent.click(
      within(screen.getByRole("dialog")).getByRole("button", { name: "Revoke session" }),
    );
    await waitFor(() => expect(service.revokeSession).toHaveBeenCalledWith(row.id));
  });

  it("revokes another Platform session after confirmation and never offers the current one", async () => {
    const service = platformService();
    listOtherSessionThenItsRemoval(service.readSessions);
    renderWorkflow(<SessionList identity={platformIdentity} service={service} />);
    const revokeButtons = await screen.findAllByRole("button", { name: "Revoke session" });
    expect(revokeButtons).toHaveLength(1);
    fireEvent.click(revokeButtons[0]);
    expect(
      within(screen.getByRole("dialog")).getByText(
        "Access from this session will end. Your current session stays signed in.",
      ),
    ).toBeInTheDocument();
    fireEvent.click(
      within(screen.getByRole("dialog")).getByRole("button", { name: "Revoke session" }),
    );
    await waitFor(() => expect(service.revokeSession).toHaveBeenCalledWith(otherRow.id));
    expect(await screen.findByText("The session has been revoked.")).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText("Office laptop")).not.toBeInTheDocument());
    await waitFor(() =>
      expect(screen.queryByRole("button", { name: "Revoke session" })).not.toBeInTheDocument(),
    );
  });

  /**
   * @given A signed-in Platform or Company user lists another session, and the revoke request is refused with 404 because that session has already ended.
   * @when They confirm revoking that session.
   * @then The list refreshes without the ended session, the already-ended notice shows, the dialog closes and no internal detail is displayed.
   */
  it.each([
    ["Platform", platformService, platformIdentity],
    ["Company", companyService, identity],
  ] as const)(
    "refreshes the %s list when the session has already ended",
    async (_, makeService, who) => {
      const service = makeService();
      listOtherSessionThenItsRemoval(service.readSessions);
      service.revokeSession.mockRejectedValueOnce(refusal(who.audience, 404));
      renderWorkflow(<SessionList identity={who} service={service} />);
      const triggers = await screen.findAllByRole("button", { name: "Revoke session" });
      await confirmRevocation(triggers[triggers.length - 1]);
      await waitFor(() => expect(service.revokeSession).toHaveBeenCalledWith(otherRow.id));
      expect(await screen.findByText("That session has already ended.")).toBeInTheDocument();
      await waitFor(() => expect(screen.queryByText("Office laptop")).not.toBeInTheDocument());
      await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
      expect(screen.queryByText("internal canary")).not.toBeInTheDocument();
    },
  );

  it("falls back to the uncertain-change message when Platform refuses with a conflict", async () => {
    const service = platformService();
    service.readSessions.mockResolvedValue(sessionPage([row, otherRow]));
    service.revokeSession.mockRejectedValueOnce(refusal("platform", 409));
    renderWorkflow(<SessionList identity={platformIdentity} service={service} />);
    await confirmRevocation(await screen.findByRole("button", { name: "Revoke session" }));
    expect(
      await screen.findByText(
        "We could not confirm the change. Review the refreshed account details before trying again.",
      ),
    ).toBeInTheDocument();
    await waitFor(() => expect(service.readSessions).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(screen.queryByText("That session has already ended.")).not.toBeInTheDocument();
  });

  it("shows an empty list without a fabricated page count", async () => {
    const service = companyService();
    service.readSessions.mockResolvedValue({
      items: [],
      meta: { mode: "page", page: 1, pageSize: 20, totalItems: 0, totalPages: 0 },
    });
    renderWorkflow(<SessionList identity={identity} service={service} />);
    expect(await screen.findByText("No sessions to show.")).toBeInTheDocument();
    expect(screen.queryByRole("navigation")).not.toBeInTheDocument();
  });
});

describe("SELF employment history", () => {
  const stint = (overrides: Record<string, unknown>) => ({
    publicId: crypto.randomUUID(),
    startDate: "2024-01-15",
    endDate: null,
    endReason: null,
    createdAt: "2026-09-27T00:00:00Z",
    updatedAt: "2026-09-27T00:00:00Z",
    ...overrides,
  });

  it("shows a Company employee their own stints, newest first and read-only", async () => {
    const service = companyService();
    service.readEmploymentHistory.mockResolvedValue({
      items: [
        stint({ startDate: "2025-09-01" }),
        stint({ endDate: "2025-03-31", endReason: "RESIGNED" }),
      ],
    });
    renderWorkflow(<OwnEmploymentHistory identity={identity} service={service} />);

    const history = await screen.findByRole("region", { name: "Employment history" });
    const stints = await within(history).findAllByRole("listitem");
    expect(stints.map((item) => item.textContent)).toEqual([
      "1 Sept 2025 – Present",
      "15 Jan 2024 – 31 Mar 2025Resigned",
    ]);
    expect(within(history).queryByRole("button")).toBeNull();
    expect(within(history).queryByRole("textbox")).toBeNull();
  });

  it("has no employment history for a Platform account", () => {
    renderWorkflow(
      <OwnEmploymentHistory identity={platformIdentity} service={platformService()} />,
    );
    expect(screen.queryByRole("region", { name: "Employment history" })).toBeNull();
  });
});

describe("SELF assignment history", () => {
  /**
   * @given A Company employee holds the Senior level and Auditor job and has a Manager and an HR contact.
   * @when They open their own assignment history.
   * @then The entry names the Job Title, the Manager and the HR contact, and offers no button or text field.
   */
  it("shows a Company employee their own assignments read-only, with their Manager and HR by name", async () => {
    const service = companyService();
    service.readAssignmentHistory.mockResolvedValue({
      items: [
        {
          publicId: "a0000000-0000-4000-8000-000000000001",
          effectiveFrom: "2026-03-01",
          effectiveTo: null,
          timeZone: "UTC",
          effectiveToTimeZone: null,
          branch: null,
          department: null,
          job: {
            publicId: "d2b3c4d5-e6f7-4081-9a2b-c3d4e5f60718",
            name: "Auditor",
            nameLanguage: "en",
            secondName: null,
            deleted: false,
          },
          level: {
            publicId: "a1b2c3d4-0000-4a1b-8c2d-000000000001",
            name: "Senior",
            nameLanguage: "en",
            secondName: null,
            deleted: false,
          },
          employmentType: "FULL_TIME",
          workLocation: "REMOTE",
          manager: {
            publicId: "e2b3c4d5-e6f7-4081-9a2b-c3d4e5f60718",
            firstName: "Karim",
            lastName: "Kamal",
            former: false,
          },
          hr: {
            publicId: "f2b3c4d5-e6f7-4081-9a2b-c3d4e5f60718",
            firstName: "Hala",
            lastName: "Fouad",
            former: false,
          },
        },
      ],
    });
    renderWorkflow(<OwnAssignmentHistory identity={identity} service={service} />);

    const history = await screen.findByRole("region", { name: "Assignment history" });
    const [entry] = await within(history).findAllByRole("listitem");
    expect(entry).toHaveTextContent("Senior Auditor");
    expect(entry).toHaveTextContent("Karim Kamal");
    expect(entry).toHaveTextContent("Hala Fouad");
    expect(within(history).queryByRole("button")).toBeNull();
    expect(within(history).queryByRole("textbox")).toBeNull();
  });

  it("has no assignment history for a Platform account", () => {
    renderWorkflow(
      <OwnAssignmentHistory identity={platformIdentity} service={platformService()} />,
    );
    expect(screen.queryByRole("region", { name: "Assignment history" })).toBeNull();
  });
});

describe("SELF display timezone", () => {
  it("lets a Company employee follow their Branch's timezone again", async () => {
    const service = companyService();
    service.readProfile.mockResolvedValue({ ...profile, timezone: "Europe/London" });
    renderWorkflow(<ProfileEditor identity={identity} service={service} />);
    expect(await screen.findByRole("img", { name: "About your timezone" })).toBeVisible();
    const zone = screen.getByRole("combobox", { name: "Time zone" });
    await waitFor(() => expect(zone).toHaveTextContent("Europe/London"));
    fireEvent.click(zone);
    fireEvent.click(await screen.findByRole("option", { name: "Follow my branch" }));
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(service.updateProfile).toHaveBeenCalledWith({ timezone: null }));
  });
});
