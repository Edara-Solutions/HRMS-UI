import { afterEach, beforeEach, describe, expect, it, vi } from "bun:test";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { z } from "zod";

import { useCompanySession } from "@/shared/auth";
import { usePreferencesStore } from "@/shared/config";

import { companySessionFixture } from "../../../../test/audience-fixtures";
import { accessPolicyBody } from "../../../../test/company-organization-fixtures";
import {
  assignmentBody,
  lastUsableOwner,
  otherOwner,
  peopleCanaries,
  peopleIds,
  personBody,
  rolesBody,
  sessionsBody,
} from "../../../../test/company-people-fixtures";
import { problemBody } from "../../../../test/operation-fakes";
import { operationNetwork } from "../../../../test/operation-request-mock";
import { navigations } from "../../../../test/router-mock";
import { CompanyPersonPage } from "./person-page";

const administrator = [
  "users:read",
  "users:update",
  "users:delete",
  "users:reset-password",
  "sessions:read",
  "sessions:revoke",
  "roles:read",
  "roles:assign",
  "company-access-policies:read",
];

interface RenderPersonOptions {
  target?: string;
  targetRole?: string | null;
  permissions?: string[];
  actorIsOwner?: boolean;
  mode?: string;
  status?: string;
  person?: Record<string, unknown>;
  periods?: Record<string, unknown>[];
  assignments?: Record<string, unknown>[];
  roster?: Record<string, unknown>[];
  /** Answers the roster read by its search and page, for a Company too large to list whole. */
  rosterPage?: (
    search: string | undefined,
    page: number,
  ) => { items: unknown[]; totalPages: number };
}

function renderPerson({
  target = peopleIds.colleague,
  targetRole = peopleIds.employeeRole,
  permissions = administrator,
  actorIsOwner = false,
  mode = "NORMAL",
  status = "ACTIVE",
  person,
  periods = [],
  assignments = [],
  roster = [],
  rosterPage,
}: RenderPersonOptions = {}) {
  const net = operationNetwork.install();
  net.on("GET /api/v1/company/users/{publicId}/assignments", () => ({
    status: 200,
    body: { items: assignments },
  }));
  net.on("GET /api/v1/company/users/{publicId}/employment-periods", () => ({
    status: 200,
    body: { items: periods },
  }));
  net.on("GET /api/v1/company/users/{publicId}", () => ({
    status: 200,
    body: personBody(target, { status, ...person }),
  }));
  net.on("GET /api/v1/company/users/{publicId}/role", () =>
    targetRole
      ? { status: 200, body: assignmentBody(target, targetRole) }
      : { status: 404, body: problemBody(404) },
  );
  net.on("GET /api/v1/company/users/{publicId}/sessions", () => ({
    status: 200,
    body: sessionsBody(),
  }));
  net.on("GET /api/v1/company/roles", () => ({ status: 200, body: rolesBody() }));
  net.on("GET /api/v1/company/users", (input) => {
    if (!rosterPage) return rosterReply(roster);
    const query = z
      .object({ query: z.object({ search: z.string().optional(), page: z.number() }) })
      .parse(input).query;
    const { items, totalPages } = rosterPage(query.search, query.page);
    return {
      status: 200,
      body: {
        items,
        meta: {
          mode: "page",
          page: query.page,
          pageSize: 100,
          totalItems: totalPages * 100,
          totalPages,
        },
      },
    };
  });
  function rosterReply(items: unknown[]) {
    return {
      status: 200,
      body: {
        items,
        meta: {
          mode: "page",
          page: 1,
          pageSize: 100,
          totalItems: roster.length,
          totalPages: roster.length > 0 ? 1 : 0,
        },
      },
    };
  }
  net.on("GET /api/v1/company/access-policy", () => ({
    status: 200,
    body: accessPolicyBody(mode),
  }));
  navigations.length = 0;
  useCompanySession
    .getState()
    .setSession(
      companySessionFixture({ publicId: peopleIds.actor, permissions, isOwner: actorIsOwner }),
    );
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <CompanyPersonPage publicId={target} />
    </QueryClientProvider>,
  );
  return net;
}

afterEach(() => {
  cleanup();
  useCompanySession.getState().clearSession();
  usePreferencesStore.setState({ locale: "en" });
});

async function confirmIn(name: string, typed?: string) {
  const dialog = await screen.findByRole("dialog");
  if (typed) fireEvent.change(within(dialog).getByRole("textbox"), { target: { value: typed } });
  fireEvent.click(within(dialog).getByRole("button", { name }));
}

const at = "2026-04-01T00:00:00.000Z";

async function chooseOption(combobox: string, option: string) {
  const trigger = await screen.findByRole("combobox", { name: combobox });
  await waitFor(() => expect(trigger).toBeEnabled());
  fireEvent.click(trigger);
  fireEvent.click(await screen.findByRole("option", { name: option }));
}

describe("Company person detail", () => {
  it("saves only edited allow-listed fields by public ID", async () => {
    const net = renderPerson();
    net.on("PATCH /api/v1/company/users/{publicId}", () => ({
      status: 200,
      body: personBody(peopleIds.colleague, { level: "L3" }),
    }));
    const level = await screen.findByLabelText("Level");
    await waitFor(() => expect(level).toBeEnabled());
    fireEvent.change(level, { target: { value: "L3" } });
    fireEvent.click(screen.getByRole("button", { name: "Save details" }));
    expect(await screen.findByText("Details saved.")).toBeInTheDocument();
    expect(net.calls.find((call) => call.key.startsWith("PATCH"))?.input).toEqual({
      params: { publicId: peopleIds.colleague },
      body: { level: "L3" },
    });
  });

  it("names the target and consequence before reissuing an invitation", async () => {
    const net = renderPerson({ status: "ONBOARDING" });
    net.on("POST /api/v1/company/users/{publicId}/invitation", () => ({ status: 204 }));
    fireEvent.click(await screen.findByRole("button", { name: "Resend invitation" }));
    expect(await screen.findByRole("dialog")).toHaveTextContent(
      "Omar Nabil receives a new invitation email.",
    );
    await confirmIn("Resend invitation");
    expect(await screen.findByText("Invitation sent to Omar Nabil.")).toBeInTheDocument();
    expect(net.calls.find((call) => call.key.endsWith("/invitation"))?.input).toEqual({
      params: { publicId: peopleIds.colleague },
      body: {},
    });
  });

  it("never reissues an invitation to an employee who already activated", async () => {
    renderPerson({ status: "ACTIVE" });
    const resend = await screen.findByRole("button", { name: "Resend invitation" });
    await waitFor(() => expect(resend).toBeDisabled());
    expect(
      screen.getByText("This action is not available in the current state."),
    ).toBeInTheDocument();
  });

  it("projects self-target restrictions onto the actor's own record", async () => {
    renderPerson({ target: peopleIds.actor });
    const reset = await screen.findByRole("button", { name: "Require a new password" });
    await waitFor(() => expect(reset).toBeDisabled());
    expect(screen.getByRole("button", { name: "Delete person" })).toBeDisabled();
    expect(screen.getAllByText("Use your own account pages for this.").length).toBeGreaterThan(0);
  });

  it("protects the last usable Owner from removal using the backend's eligibility", async () => {
    renderPerson({
      target: peopleIds.owner,
      targetRole: peopleIds.ownerRole,
      person: lastUsableOwner,
    });
    expect(await screen.findByText("Owner", { selector: "span" })).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Delete person" })).toBeDisabled(),
    );
    expect(screen.getByRole("button", { name: "Remove role" })).toBeDisabled();
    expect(
      screen.getAllByText(
        "This person is the Company's last usable Owner. Transfer ownership first.",
      ).length,
    ).toBeGreaterThan(0);
    expect(
      screen.getAllByText("The company Owner changes only through ownership transfer.").length,
    ).toBeGreaterThan(0);
  });

  it("keeps Owner protection when the role catalogue cannot be read", async () => {
    renderPerson({
      target: peopleIds.owner,
      targetRole: peopleIds.ownerRole,
      person: lastUsableOwner,
      permissions: administrator.filter((permission) => permission !== "roles:read"),
    });
    expect(await screen.findByText("Owner", { selector: "span" })).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Delete person" })).toBeDisabled(),
    );
  });

  it("never infers ownership from the role catalogue", async () => {
    renderPerson({ target: peopleIds.owner, targetRole: peopleIds.ownerRole });
    const remove = await screen.findByRole("button", { name: "Delete person" });
    await waitFor(() => expect(screen.getByRole("button", { name: "Remove role" })).toBeEnabled());
    expect(remove).toBeEnabled();
    expect(screen.queryByText("Owner", { selector: "span" })).toBeNull();
  });

  it("allows removing an Owner who is not the last usable Owner", async () => {
    renderPerson({
      target: peopleIds.owner,
      targetRole: peopleIds.ownerRole,
      status: "SUSPENDED",
      person: otherOwner,
    });
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Delete person" })).toBeEnabled(),
    );
    expect(await screen.findByRole("button", { name: "Remove role" })).toBeDisabled();
  });

  it("offers the last usable Owner only working statuses and says why", async () => {
    renderPerson({
      target: peopleIds.owner,
      targetRole: peopleIds.ownerRole,
      person: lastUsableOwner,
    });
    const status = await screen.findByRole("combobox", { name: "Status" });
    await waitFor(() => expect(status).toBeEnabled());
    fireEvent.click(status);
    const options = (await screen.findAllByRole("option")).map((option) => option.textContent);
    expect(options).toEqual(["Active", "Onboarding", "Probation"]);
  });

  it("explains a server refusal to remove an Owner", async () => {
    const net = renderPerson({
      target: peopleIds.owner,
      targetRole: peopleIds.ownerRole,
      person: otherOwner,
    });
    net.on("DELETE /api/v1/company/users/{publicId}", () => ({
      status: 403,
      body: problemBody(403),
    }));
    net.on("GET /api/v1/company/me", () => ({
      status: 200,
      body: companySessionFixture({ publicId: peopleIds.actor, permissions: administrator }).user,
    }));
    const remove = await screen.findByRole("button", { name: "Delete person" });
    await waitFor(() => expect(remove).toBeEnabled());
    fireEvent.click(remove);
    await confirmIn("Delete person", "EMP-0");
    expect(
      await screen.findByText(
        "This change would leave the Company without a usable Owner. Transfer ownership first.",
      ),
    ).toBeInTheDocument();
    expect(navigations).toEqual([]);
  });

  it("explains a server refusal to set an Owner's status that cannot sign in", async () => {
    const net = renderPerson({
      target: peopleIds.owner,
      targetRole: peopleIds.ownerRole,
      person: otherOwner,
    });
    net.on("PATCH /api/v1/company/users/{publicId}", () => ({
      status: 403,
      body: problemBody(403),
    }));
    net.on("GET /api/v1/company/me", () => ({
      status: 200,
      body: companySessionFixture({ publicId: peopleIds.actor, permissions: administrator }).user,
    }));
    const status = await screen.findByRole("combobox", { name: "Status" });
    await waitFor(() => expect(status).toBeEnabled());
    fireEvent.click(status);
    fireEvent.click(await screen.findByRole("option", { name: "Suspended" }));
    fireEvent.click(screen.getByRole("button", { name: "Save details" }));
    expect(
      await screen.findByText(
        "This change would leave the Company without a usable Owner. Transfer ownership first.",
      ),
    ).toBeInTheDocument();
  });

  it("keeps the generic refusal for an Owner edit that cannot affect continuity", async () => {
    const net = renderPerson({
      target: peopleIds.owner,
      targetRole: peopleIds.ownerRole,
      person: otherOwner,
    });
    net.on("PATCH /api/v1/company/users/{publicId}", () => ({
      status: 403,
      body: problemBody(403),
    }));
    net.on("GET /api/v1/company/me", () => ({
      status: 200,
      body: companySessionFixture({ publicId: peopleIds.actor, permissions: administrator }).user,
    }));
    const firstName = await screen.findByLabelText("First name");
    await waitFor(() => expect(firstName).toBeEnabled());
    fireEvent.change(firstName, { target: { value: "Layla" } });
    fireEvent.click(screen.getByRole("button", { name: "Save details" }));
    expect(
      await screen.findByText(
        "You can no longer make this change. Your access and this record were refreshed.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.queryByText(
        "This change would leave the Company without a usable Owner. Transfer ownership first.",
      ),
    ).toBeNull();
  });

  it("never offers the Owner role for assignment", async () => {
    renderPerson();
    fireEvent.click(await screen.findByRole("combobox", { name: "Change role" }));
    const options = (await screen.findAllByRole("option")).map((option) => option.textContent);
    expect(options).toEqual(["Manager"]);
  });

  it("requires the actor to be the Owner and the typed code to transfer ownership", async () => {
    const net = renderPerson({
      actorIsOwner: true,
    });
    net.on("POST /api/v1/company/roles/transfer-ownership", () => ({ status: 204 }));
    net.on("GET /api/v1/company/me", () => ({
      status: 200,
      body: companySessionFixture({ publicId: peopleIds.actor, permissions: administrator }).user,
    }));
    const transfer = await screen.findByRole("button", { name: "Transfer ownership" });
    await waitFor(() => expect(transfer).toBeEnabled());
    fireEvent.click(transfer);
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByRole("button", { name: "Transfer ownership" })).toBeDisabled();
    await confirmIn("Transfer ownership", "EMP-7");
    expect(await screen.findByText("Omar Nabil is now the Owner.")).toBeInTheDocument();
    expect(net.calls.find((call) => call.key.endsWith("transfer-ownership"))?.input).toEqual({
      body: { toUserPublicId: peopleIds.colleague },
    });
    await waitFor(() => expect(net.count("GET /api/v1/company/me")).toBe(1));
  });

  it("keeps transfer disabled for a non-Owner actor", async () => {
    renderPerson();
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Transfer ownership" })).toBeDisabled(),
    );
    expect(screen.getByText("Only the current Owner can transfer ownership.")).toBeInTheDocument();
  });

  it("reconciles a stale role change and never retries it", async () => {
    const net = renderPerson();
    net.on("POST /api/v1/company/users/{publicId}/role", () => ({
      status: 409,
      body: problemBody(409),
    }));
    fireEvent.click(await screen.findByRole("combobox", { name: "Change role" }));
    fireEvent.click(await screen.findByRole("option", { name: "Manager" }));
    fireEvent.click(screen.getByRole("button", { name: "Assign role" }));
    expect(await screen.findByRole("dialog")).toHaveTextContent(
      "Omar Nabil will lose the permissions of Employee and get those of Manager.",
    );
    await confirmIn("Assign role");
    expect(
      await screen.findByText(
        "This record changed since you opened it. It has been refreshed; review it before trying again.",
      ),
    ).toBeInTheDocument();
    expect(net.count("POST /api/v1/company/users/{publicId}/role")).toBe(1);
    await waitFor(() => expect(net.count("GET /api/v1/company/users/{publicId}/role")).toBe(2));
  });

  it("deletes only after the typed employee code and returns to the roster", async () => {
    const net = renderPerson();
    net.on("DELETE /api/v1/company/users/{publicId}", () => ({ status: 204 }));
    fireEvent.click(await screen.findByRole("button", { name: "Delete person" }));
    await confirmIn("Delete person", "EMP-7");
    await waitFor(() => expect(navigations).toEqual([{ to: "/company/people" }]));
    expect(net.count("DELETE /api/v1/company/users/{publicId}")).toBe(1);
  });

  it("revokes one named session and keeps network identifiers out of the page", async () => {
    const net = renderPerson();
    net.on("DELETE /api/v1/company/users/{publicId}/sessions/{sessionPublicId}", () => ({
      status: 204,
    }));
    fireEvent.click(await screen.findByRole("button", { name: "Sign out Work laptop" }));
    await confirmIn("Sign out");
    expect(await screen.findByText("Work laptop was signed out.")).toBeInTheDocument();
    expect(net.calls.find((call) => call.key.includes("/sessions/"))?.input).toEqual({
      params: { publicId: peopleIds.colleague, sessionPublicId: peopleIds.session },
    });
    for (const canary of peopleCanaries) expect(document.body.textContent).not.toContain(canary);
  });

  /**
   * @given A Company person page in READ_ONLY, FROZEN or MAINTENANCE access mode.
   * @when The page loads.
   * @then Resend invitation, the First name field and Delete person are all disabled.
   */
  it.each(["READ_ONLY", "FROZEN", "MAINTENANCE"])(
    "disables every command in %s mode",
    async (mode) => {
      renderPerson({ mode });
      await waitFor(() =>
        expect(screen.getByRole("button", { name: "Resend invitation" })).toBeDisabled(),
      );
      expect(screen.getByLabelText("First name")).toBeDisabled();
      expect(screen.getByRole("button", { name: "Delete person" })).toBeDisabled();
    },
  );

  it("treats a missing role assignment as no role, not a concealed person", async () => {
    renderPerson({ targetRole: null });
    expect(await screen.findByText("No role is assigned.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Remove role" })).toBeNull();
  });
});

/** Pins today's date, the hire date a return is offered, without faking React Query's timers. */
function returnOn(day: string) {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(`${day}T09:00:00`));
  });
  afterEach(() => vi.useRealTimers());
}

describe("Company person leaving and rehire", () => {
  returnOn("2026-11-15");
  const retired = {
    publicId: "c1a2b3c4-d5e6-4f70-8a91-b2c3d4e5f607",
    name: "Fax Operator",
    nameLanguage: "en" as const,
    secondName: null,
  };
  const archiveClerk = {
    publicId: "d2b3c4d5-e6f7-4081-9a2b-c3d4e5f60718",
    name: "Archive Clerk",
    nameLanguage: "en" as const,
    secondName: null,
  };
  const formerHolder = {
    status: "RESIGNED",
    terminationDate: "2026-06-30",
    jobPublicId: retired.publicId,
    job: { ...retired, deleted: true },
  };

  function renderFormerHolder() {
    const net = renderPerson({
      permissions: [...administrator, "company-jobs:read"],
      person: formerHolder,
    });
    net.on("GET /api/v1/company/jobs", () => ({
      status: 200,
      body: { items: [{ ...archiveClerk, createdAt: at, updatedAt: at }] },
    }));
    return net;
  }

  it("shows a former employee's deleted job by name with no forced choice", async () => {
    renderFormerHolder();

    expect(await screen.findByText("Fax Operator")).toBeVisible();
    expect(screen.getByText("Deleted")).toBeVisible();
    expect(screen.queryByText(/can’t be reactivated/)).toBeNull();
    expect(await screen.findByText("Change job…")).toBeVisible();
    expect(screen.queryByText("Select an active job…")).toBeNull();
    await waitFor(() => expect(screen.getByRole("button", { name: "Save details" })).toBeEnabled());
  });

  it("blocks reactivation until the deleted job is replaced, then sends one update", async () => {
    const net = renderFormerHolder();
    net.on("PATCH /api/v1/company/users/{publicId}", () => ({
      status: 200,
      body: personBody(peopleIds.colleague, {
        status: "ACTIVE",
        jobPublicId: archiveClerk.publicId,
        job: { ...archiveClerk, deleted: false },
      }),
    }));

    await chooseOption("Status", "Active");

    expect(
      await screen.findByText(
        "Omar Nabil can’t be reactivated with deleted assignments. Choose active replacements, or clear them.",
      ),
    ).toBeVisible();
    expect(screen.getByText("Choose an active job or No job.")).toBeVisible();
    expect(screen.getByText("Select an active job…")).toBeVisible();
    expect(screen.getByRole("button", { name: "Save details" })).toBeDisabled();

    await chooseOption("Job", "Archive Clerk");

    await waitFor(() => expect(screen.queryByText(/can’t be reactivated/)).toBeNull());
    const save = screen.getByRole("button", { name: "Save details" });
    expect(save).toBeEnabled();
    fireEvent.click(save);
    expect(await screen.findByText("Details saved.")).toBeInTheDocument();
    expect(net.calls.find((call) => call.key.startsWith("PATCH"))?.input).toEqual({
      params: { publicId: peopleIds.colleague },
      body: {
        status: "ACTIVE",
        hireDate: "2026-11-15",
        terminationDate: null,
        jobPublicId: archiveClerk.publicId,
      },
    });
  });

  it("reactivates with No job when the deleted job is cleared", async () => {
    const net = renderFormerHolder();
    net.on("PATCH /api/v1/company/users/{publicId}", () => ({
      status: 200,
      body: personBody(peopleIds.colleague, { status: "ACTIVE" }),
    }));

    await chooseOption("Status", "Probation");
    await chooseOption("Job", "No job");
    fireEvent.click(screen.getByRole("button", { name: "Save details" }));

    expect(await screen.findByText("Details saved.")).toBeInTheDocument();
    expect(net.calls.find((call) => call.key.startsWith("PATCH"))?.input).toMatchObject({
      body: {
        status: "PROBATION",
        hireDate: "2026-11-15",
        terminationDate: null,
        jobPublicId: null,
      },
    });
  });

  /**
   * @given A former employee still holds a deleted branch.
   * @when HR sets the status to Active, then picks an active branch and saves.
   * @then Save stays disabled until the branch is replaced, and one update sends the status and the new branch.
   */
  it("treats a deleted branch like a deleted job when reactivating", async () => {
    const portSaid = {
      publicId: "f1a2b3c4-d5e6-4f70-8a91-b2c3d4e5f607",
      name: "Port Said Office",
      nameLanguage: "en" as const,
      secondName: null,
    };
    const cairo = {
      publicId: "f2a2b3c4-d5e6-4f70-8a91-b2c3d4e5f607",
      name: "Cairo HQ",
      nameLanguage: "en" as const,
      secondName: null,
    };
    const net = renderPerson({
      permissions: [...administrator, "company-branches:read"],
      person: {
        status: "RESIGNED",
        terminationDate: "2026-06-30",
        branchPublicId: portSaid.publicId,
        branch: { ...portSaid, deleted: true },
      },
    });
    net.on("GET /api/v1/company/branches", () => ({
      status: 200,
      body: {
        items: [
          {
            ...cairo,
            city: "Cairo",
            country: "Egypt",
            streetAddress: null,
            timeZone: null,
            createdAt: at,
            updatedAt: at,
          },
        ],
      },
    }));
    net.on("PATCH /api/v1/company/users/{publicId}", () => ({
      status: 200,
      body: personBody(peopleIds.colleague, { status: "ACTIVE", branchPublicId: cairo.publicId }),
    }));

    expect(await screen.findByText("Port Said Office")).toBeVisible();
    expect(screen.getByText("Deleted")).toBeVisible();
    await chooseOption("Status", "Active");
    expect(await screen.findByText("Choose an active branch or Unassigned.")).toBeVisible();
    expect(screen.getByRole("button", { name: "Save details" })).toBeDisabled();

    await chooseOption("Branch", "Cairo HQ — Cairo, Egypt");
    const save = screen.getByRole("button", { name: "Save details" });
    await waitFor(() => expect(save).toBeEnabled());
    fireEvent.click(save);
    expect(await screen.findByText("Details saved.")).toBeInTheDocument();
    expect(net.calls.find((call) => call.key.startsWith("PATCH"))?.input).toMatchObject({
      body: { status: "ACTIVE", terminationDate: null, branchPublicId: cairo.publicId },
    });
  });

  it("asks for the termination date when someone leaves and sends it with the status", async () => {
    const net = renderPerson();
    net.on("PATCH /api/v1/company/users/{publicId}", () => ({
      status: 200,
      body: personBody(peopleIds.colleague, { status: "RESIGNED", terminationDate: "2026-10-31" }),
    }));

    await chooseOption("Status", "Resigned");
    const date = await screen.findByLabelText("Termination date");
    fireEvent.click(screen.getByRole("button", { name: "Save details" }));
    expect(await screen.findByText("This field is required.")).toBeVisible();
    expect(net.calls.some((call) => call.key.startsWith("PATCH"))).toBe(false);

    fireEvent.change(date, { target: { value: "2026-10-31" } });
    fireEvent.click(screen.getByRole("button", { name: "Save details" }));

    expect(await screen.findByText("Details saved.")).toBeInTheDocument();
    expect(net.calls.find((call) => call.key.startsWith("PATCH"))?.input).toEqual({
      params: { publicId: peopleIds.colleague },
      body: { status: "RESIGNED", terminationDate: "2026-10-31" },
    });
  });

  it("shows a server refusal that names the job on the Job field", async () => {
    const net = renderPerson({
      permissions: [...administrator, "company-jobs:read"],
      person: {
        ...formerHolder,
        jobPublicId: archiveClerk.publicId,
        job: { ...archiveClerk, deleted: false },
      },
    });
    net.on("GET /api/v1/company/jobs", () => ({
      status: 200,
      body: { items: [{ ...archiveClerk, createdAt: at, updatedAt: at }] },
    }));
    // The job was deleted after the page loaded, so only the server knows.
    net.on("PATCH /api/v1/company/users/{publicId}", () => ({
      status: 422,
      body: problemBody(422, { invalidParams: ["/jobPublicId"] }),
    }));

    await chooseOption("Status", "Active");
    const save = screen.getByRole("button", { name: "Save details" });
    await waitFor(() => expect(save).toBeEnabled());
    fireEvent.click(save);

    expect(
      await screen.findByText("Select an active job. This one is no longer available."),
    ).toBeVisible();
  });
});

describe("Company person employment history", () => {
  returnOn("2025-09-01");
  const period = (overrides: Record<string, unknown>) => ({
    publicId: crypto.randomUUID(),
    startDate: "2024-01-15",
    endDate: null,
    endReason: null,
    note: null,
    createdAt: at,
    updatedAt: at,
    ...overrides,
  });

  it("lists each stint newest first with its reason and note", async () => {
    renderPerson({
      periods: [
        period({ startDate: "2025-09-01" }),
        period({ endDate: "2025-03-31", endReason: "RESIGNED", note: "Moved abroad" }),
      ],
    });

    const history = await screen.findByRole("region", { name: "Employment history" });
    const stints = await within(history).findAllByRole("listitem");
    expect(stints).toHaveLength(2);
    expect(stints[0]).toHaveTextContent("1 Sept 2025 – Present");
    expect(stints[1]).toHaveTextContent("15 Jan 2024 – 31 Mar 2025");
    expect(stints[1]).toHaveTextContent("Resigned");
    expect(stints[1]).toHaveTextContent("Moved abroad");
  });

  it("offers today as the return date and refuses one before the leaving date", async () => {
    const net = renderPerson({
      person: { status: "RESIGNED", terminationDate: "2025-03-31" },
    });
    net.on("PATCH /api/v1/company/users/{publicId}", () => ({
      status: 200,
      body: personBody(peopleIds.colleague, { hireDate: "2025-09-15" }),
    }));

    await chooseOption("Status", "Active");
    const hireDate = screen.getByLabelText("Hire date");
    expect(hireDate).toHaveValue("2025-09-01");

    fireEvent.change(hireDate, { target: { value: "2025-03-31" } });
    expect(
      await screen.findByText("Enter the day they return, after their leaving date (31 Mar 2025)."),
    ).toBeVisible();
    expect(screen.getByRole("button", { name: "Save details" })).toBeDisabled();

    fireEvent.change(hireDate, { target: { value: "2025-09-15" } });
    const save = screen.getByRole("button", { name: "Save details" });
    await waitFor(() => expect(save).toBeEnabled());
    fireEvent.click(save);

    expect(await screen.findByText("Details saved.")).toBeInTheDocument();
    expect(net.calls.find((call) => call.key.startsWith("PATCH"))?.input).toMatchObject({
      body: { status: "ACTIVE", hireDate: "2025-09-15", terminationDate: null },
    });
  });

  it("takes an optional leaving note when someone leaves", async () => {
    const net = renderPerson();
    net.on("PATCH /api/v1/company/users/{publicId}", () => ({
      status: 200,
      body: personBody(peopleIds.colleague, {
        status: "RESIGNED",
        terminationDate: "2026-10-31",
        terminationNote: "Moved abroad",
      }),
    }));
    expect(screen.queryByLabelText("Leaving note")).not.toBeInTheDocument();

    await chooseOption("Status", "Resigned");
    fireEvent.change(await screen.findByLabelText("Termination date"), {
      target: { value: "2026-10-31" },
    });
    fireEvent.change(screen.getByLabelText("Leaving note"), { target: { value: "Moved abroad" } });
    fireEvent.click(screen.getByRole("button", { name: "Save details" }));

    expect(await screen.findByText("Details saved.")).toBeInTheDocument();
    expect(net.calls.find((call) => call.key.startsWith("PATCH"))?.input).toMatchObject({
      body: { status: "RESIGNED", terminationDate: "2026-10-31", terminationNote: "Moved abroad" },
    });
  });
});

/** One Organization Assignment as the history read returns it. */
function assignmentEntry(overrides: Record<string, unknown> = {}) {
  return {
    publicId: "a0000000-0000-4000-8000-000000000001",
    effectiveFrom: "2024-01-15",
    effectiveTo: null,
    timeZone: "UTC",
    effectiveToTimeZone: null,
    branch: null,
    department: null,
    job: null,
    level: null,
    employmentType: "FULL_TIME",
    workLocation: null,
    manager: null,
    hr: null,
    ...overrides,
  };
}

const contact = (publicId: string, firstName: string, former = false) => ({
  publicId,
  firstName,
  lastName: "Kamal",
  former,
});

describe("Company person assignments", () => {
  /**
   * @given A person has two assignments; the newer one is in another timezone, with a deleted job and a former Manager.
   * @when Their page shows the assignment history.
   * @then The newer one is first and marks the timezone, the deleted job, the former Manager and the changed job, but not the unchanged level.
   */
  it("lists assignments newest first, marking what changed, deleted entries, former contacts and another zone", async () => {
    renderPerson({
      assignments: [
        assignmentEntry({
          publicId: "a0000000-0000-4000-8000-000000000002",
          effectiveFrom: "2026-03-01",
          timeZone: "Asia/Dubai",
          job: {
            publicId: peopleIds.employeeRole,
            name: "Auditor",
            nameLanguage: "en",
            secondName: null,
            deleted: true,
          },
          manager: contact(peopleIds.owner, "Karim", true),
        }),
        assignmentEntry({
          effectiveTo: "2026-03-01",
          job: {
            publicId: peopleIds.managerRole,
            name: "Accountant",
            nameLanguage: "en",
            secondName: null,
            deleted: false,
          },
          manager: contact(peopleIds.owner, "Karim"),
        }),
      ],
    });

    const history = await screen.findByRole("region", { name: "Assignment history" });
    const [current, earlier] = await within(history).findAllByRole("listitem");
    expect(current).toHaveTextContent("1 Mar 2026 – Present");
    // The earlier one ended the day before the current one began.
    expect(earlier).toHaveTextContent("15 Jan 2024 – 28 Feb 2026");
    expect(within(current).getByText("Asia/Dubai")).toBeInTheDocument();
    expect(within(current).getByRole("img", { name: "About this timezone" })).toBeInTheDocument();
    expect(within(earlier).queryByText("UTC")).not.toBeInTheDocument();
    expect(within(current).getByText("Deleted")).toBeInTheDocument();
    expect(within(current).getByText("Former employee")).toBeInTheDocument();
    const job = within(current).getByText("Job").nextElementSibling;
    expect(job).toHaveTextContent("AuditorDeleted (changed)");
    expect(within(current).getByText("Level").nextElementSibling).not.toHaveTextContent(
      "(changed)",
    );
  });

  it("dates an assignment change from today unless HR backdates it, and sends only a backdated day", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-04-10T12:00:00Z"));
    try {
      const net = renderPerson();
      net.on("PATCH /api/v1/company/users/{publicId}", () => ({
        status: 200,
        body: personBody(peopleIds.colleague, { level: "L3" }),
      }));
      const level = await screen.findByLabelText("Level");
      await waitFor(() => expect(level).toBeEnabled());
      expect(screen.queryByLabelText("Effective from")).not.toBeInTheDocument();

      fireEvent.change(level, { target: { value: "L3" } });
      const effective = await screen.findByLabelText("Effective from");
      expect(effective).toHaveValue("2026-04-10");
      expect(effective).toHaveAttribute("max", "2026-04-10");
      expect(screen.getByRole("img", { name: "About the effective date" })).toBeInTheDocument();
      fireEvent.change(effective, { target: { value: "2026-03-15" } });
      fireEvent.click(screen.getByRole("button", { name: "Save details" }));

      expect(await screen.findByText("Details saved.")).toBeInTheDocument();
      expect(net.calls.find((call) => call.key.startsWith("PATCH"))?.input).toEqual({
        params: { publicId: peopleIds.colleague },
        body: { level: "L3", assignmentEffectiveDate: "2026-03-15" },
      });
    } finally {
      vi.useRealTimers();
    }
  });

  it("offers only current employees other than the person as Manager and sends the choice", async () => {
    const net = renderPerson({
      roster: [
        personBody(peopleIds.owner),
        personBody(peopleIds.actor, { status: "RESIGNED", terminationDate: "2025-01-31" }),
        personBody(peopleIds.colleague),
      ],
    });
    net.on("PATCH /api/v1/company/users/{publicId}", () => ({
      status: 200,
      body: personBody(peopleIds.colleague),
    }));
    expect(await screen.findByRole("img", { name: "About the manager" })).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "About the HR contact" })).toBeInTheDocument();

    const trigger = await screen.findByRole("combobox", { name: "Manager" });
    await waitFor(() => expect(trigger).toBeEnabled());
    fireEvent.click(trigger);
    const options = (await screen.findAllByRole("option")).map((option) => option.textContent);
    expect(options).toEqual(["No manager", "Laila Hassan"]);
    fireEvent.click(screen.getByRole("option", { name: "Laila Hassan" }));
    fireEvent.click(screen.getByRole("button", { name: "Save details" }));

    expect(await screen.findByText("Details saved.")).toBeInTheDocument();
    expect(net.calls.find((call) => call.key.startsWith("PATCH"))?.input).toMatchObject({
      body: { managerPublicId: peopleIds.owner },
    });
  });

  it("finds a Manager in a Company too large to list by searching the roster on the server", async () => {
    const filler = (page: number) =>
      Array.from({ length: 5 }, (_, index) =>
        personBody(`00000000-0000-4000-8000-${String(page * 1000 + index).padStart(12, "0")}`),
      );
    const zayn = personBody("9c8b7a6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d", {
      firstName: "Zayn",
      lastName: "Fathy",
    });
    const net = renderPerson({
      rosterPage: (search, page) =>
        search?.toLowerCase().startsWith("zay")
          ? { items: [zayn], totalPages: 1 }
          : { items: filler(page), totalPages: 12 },
    });
    net.on("PATCH /api/v1/company/users/{publicId}", () => ({
      status: 200,
      body: personBody(peopleIds.colleague),
    }));
    const trigger = await screen.findByRole("combobox", { name: "Manager" });
    await waitFor(() => expect(trigger).toBeEnabled());
    fireEvent.click(trigger);
    fireEvent.change(await screen.findByPlaceholderText("Search people by name or email"), {
      target: { value: "Zay" },
    });
    // The search waits for typing to pause, then asks the server: allow for both under load.
    fireEvent.click(await screen.findByRole("option", { name: "Zayn Fathy" }, { timeout: 5000 }));
    expect(trigger).toHaveTextContent("Zayn Fathy");
    fireEvent.click(screen.getByRole("button", { name: "Save details" }));

    expect(await screen.findByText("Details saved.")).toBeInTheDocument();
    expect(net.calls.find((call) => call.key.startsWith("PATCH"))?.input).toMatchObject({
      body: { managerPublicId: zayn.publicId },
    });
  }, 15_000);

  it("shows a held Manager who has left by name with a Former employee flag", async () => {
    renderPerson({ person: { manager: contact(peopleIds.owner, "Karim", true) } });
    expect(await screen.findByText("Karim Kamal")).toBeInTheDocument();
    expect(screen.getAllByText("Former employee").length).toBeGreaterThan(0);
  });
});

describe("Company person catalog names for an Arabic reader", () => {
  const accountant = {
    publicId: "c1a2b3c4-d5e6-4f70-8a91-b2c3d4e5f607",
    name: "Accountant",
    nameLanguage: "en" as const,
    secondName: "محاسب",
  };
  const auditor = {
    publicId: "d2b3c4d5-e6f7-4081-9a2b-c3d4e5f60718",
    name: "Auditor",
    nameLanguage: "en" as const,
    secondName: null,
  };
  const stamped = (entry: Record<string, unknown>) => ({ ...entry, createdAt: at, updatedAt: at });
  const branchRow = (entry: Record<string, unknown>) =>
    stamped({ ...entry, city: "Cairo", country: "Egypt", streetAddress: null, timeZone: null });

  /**
   * @given An Arabic reader editing an employee, with catalog entries with and without Arabic names.
   * @when The Branch, Department and Job pickers are opened.
   * @then Each shows Arabic where it exists and the existing name otherwise, sorted by what is shown.
   */
  it("names picker options in the reader's language", async () => {
    usePreferencesStore.setState({ locale: "ar" });
    const net = renderPerson({
      permissions: [
        ...administrator,
        "company-branches:read",
        "company-departments:read",
        "company-jobs:read",
      ],
    });
    net.on("GET /api/v1/company/branches", () => ({
      status: 200,
      body: { items: [branchRow(accountant), branchRow(auditor)] },
    }));
    for (const catalog of ["departments", "jobs"])
      net.on(`GET /api/v1/company/${catalog}`, () => ({
        status: 200,
        body: { items: [stamped(accountant), stamped(auditor)] },
      }));

    for (const [picker, expected] of [
      ["Branch", ["Unassigned", "محاسب — Cairo, Egypt", "Auditor — Cairo, Egypt"]],
      ["Department", ["Unassigned", "محاسب", "Auditor"]],
      ["Job", ["No job", "محاسب", "Auditor"]],
    ] as const) {
      const trigger = await screen.findByRole("combobox", { name: picker });
      await waitFor(() => expect(trigger).toBeEnabled());
      fireEvent.click(trigger);
      const options = await screen.findAllByRole("option");
      expect(options.map((option) => option.textContent)).toEqual([...expected]);
      fireEvent.click(options[0] as HTMLElement);
    }
  });

  /**
   * @given An Arabic reader who may not edit, and an employee holding a job with both names and a deleted department with one.
   * @when The details and the assignment history are shown.
   * @then Both name the job in Arabic and keep the department's only name.
   */
  it("names held entries and history in the reader's language", async () => {
    usePreferencesStore.setState({ locale: "ar" });
    const job = { ...accountant, deleted: false };
    const department = { ...auditor, deleted: true };
    renderPerson({
      permissions: ["users:read", "company-access-policies:read"],
      person: { job, jobPublicId: job.publicId, department, departmentPublicId: auditor.publicId },
      assignments: [assignmentEntry({ job, department })],
    });

    const details = await screen.findByRole("region", { name: "Details" });
    expect(within(details).getByText("محاسب")).toBeInTheDocument();
    expect(within(details).getByText("Auditor")).toBeInTheDocument();
    const history = await screen.findByRole("region", { name: "Assignment history" });
    expect(await within(history).findByText("محاسب")).toBeInTheDocument();
    expect(within(history).getByText("Auditor")).toBeInTheDocument();
  });
});
