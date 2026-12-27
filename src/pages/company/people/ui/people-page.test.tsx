import { afterEach, describe, expect, it } from "bun:test";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

import { useCompanySession } from "@/shared/auth";
import { usePreferencesStore } from "@/shared/config";
import { i18next } from "@/shared/i18n";

import { companySessionFixture } from "../../../../test/audience-fixtures";
import { accessPolicyBody } from "../../../../test/company-organization-fixtures";
import {
  lastUsableOwner,
  levelListBody,
  peopleCanaries,
  peopleIds,
  personBody,
  rosterBody,
  seniorLevel,
} from "../../../../test/company-people-fixtures";
import { problemBody } from "../../../../test/operation-fakes";
import { operationNetwork } from "../../../../test/operation-request-mock";
import { navigations } from "../../../../test/router-mock";
import type { RosterSearch } from "../model/roster";
import { CompanyPeoplePage } from "./people-page";

const listKey = "GET /api/v1/company/users";
const bulkUpdateKey = "PATCH /api/v1/company/users/bulk";
const bulkDeleteKey = "DELETE /api/v1/company/users/bulk";
const manager = [
  "users:read",
  "users:create",
  "users:update",
  "users:delete",
  "company-access-policies:read",
];

function renderRoster({
  permissions = manager,
  mode = "NORMAL",
  search = {},
  delegated = false,
  roster = rosterBody([peopleIds.actor, peopleIds.colleague, peopleIds.owner]),
}: {
  permissions?: string[];
  mode?: string;
  search?: RosterSearch;
  delegated?: boolean;
  roster?: unknown;
} = {}) {
  const net = operationNetwork.install();
  net.on(listKey, () => ({ status: 200, body: roster }));
  net.on("GET /api/v1/company/access-policy", () => ({
    status: 200,
    body: accessPolicyBody(mode),
  }));
  navigations.length = 0;
  useCompanySession.getState().setSession(
    companySessionFixture({
      publicId: peopleIds.actor,
      permissions,
      ...(delegated && { delegation: supportDelegation }),
    }),
  );
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <CompanyPeoplePage search={search} />
    </QueryClientProvider>,
  );
  return net;
}

afterEach(() => {
  cleanup();
  useCompanySession.getState().clearSession();
  usePreferencesStore.setState({ locale: "en" });
});
const supportDelegation = {
  accessSessionPublicId: "5d2f7b0e-31a4-4c55-9a0e-0d6f3c2b1a90",
  companyName: "Edara Labs",
  reason: "SUPPORT_REQUEST",
  scope: "CHANGE",
  expiresAt: "2099-01-01T00:00:00.000Z",
} as const;

describe("Company roster", () => {
  it("reads one bounded, Company-bound page from the URL search", async () => {
    const net = renderRoster({ search: { q: "omar", status: "ACTIVE", page: 2 } });
    expect(await screen.findByRole("link", { name: "Omar Nabil" })).toHaveAttribute(
      "href",
      `/company/people/${peopleIds.colleague}`,
    );
    expect(net.calls.find((call) => call.key === listKey)?.input).toEqual({
      query: { search: "omar", status: "ACTIVE", page: 2, pageSize: 20, sort: "nameAsc" },
    });
    expect(JSON.stringify(net.calls)).not.toContain(companySessionFixture().user.companyPublicId);
  });

  it("never lets the actor select themselves for a bulk command", async () => {
    renderRoster();
    expect(await screen.findByRole("checkbox", { name: "Select Sara Ahmed" })).toBeDisabled();
    expect(screen.getByRole("checkbox", { name: "Select Omar Nabil" })).toBeEnabled();
  });

  it("reports a partial bulk status change by person without backend text", async () => {
    const net = renderRoster();
    net.on(bulkUpdateKey, () => ({
      status: 200,
      body: {
        success: [personBody(peopleIds.colleague, { status: "SUSPENDED" })],
        errors: [{ index: 1, publicId: peopleIds.owner, error: "bulk-error-canary" }],
      },
    }));
    fireEvent.click(await screen.findByRole("checkbox", { name: "Select Omar Nabil" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Select Laila Hassan" }));
    fireEvent.click(screen.getByRole("combobox", { name: "New status" }));
    fireEvent.click(await screen.findByRole("option", { name: "Suspended" }));
    fireEvent.click(screen.getByRole("button", { name: "Change status" }));
    fireEvent.click(
      within(await screen.findByRole("dialog")).getByRole("button", { name: "Change status" }),
    );
    const summary = await screen.findByRole("alert");
    expect(summary).toHaveTextContent("1 person updated");
    expect(summary).toHaveTextContent("Laila Hassan");
    expect(net.calls.find((call) => call.key === bulkUpdateKey)?.input).toEqual({
      body: [
        { publicId: peopleIds.colleague, status: "SUSPENDED", terminationDate: null },
        { publicId: peopleIds.owner, status: "SUSPENDED", terminationDate: null },
      ],
    });
    for (const canary of peopleCanaries) expect(document.body.textContent).not.toContain(canary);
  });

  it("asks for one termination date when moving people to a former status", async () => {
    const net = renderRoster();
    net.on(bulkUpdateKey, () => ({
      status: 200,
      body: {
        success: [
          personBody(peopleIds.colleague, { status: "RESIGNED", terminationDate: "2026-10-31" }),
        ],
        errors: [],
      },
    }));
    fireEvent.click(await screen.findByRole("checkbox", { name: "Select Omar Nabil" }));
    expect(screen.queryByLabelText("Termination date")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("combobox", { name: "New status" }));
    fireEvent.click(await screen.findByRole("option", { name: "Resigned" }));

    const apply = screen.getByRole("button", { name: "Change status" });
    expect(apply).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Termination date"), {
      target: { value: "2026-10-31" },
    });
    expect(apply).toBeEnabled();
    fireEvent.click(apply);
    fireEvent.click(
      within(await screen.findByRole("dialog")).getByRole("button", { name: "Change status" }),
    );

    expect(await screen.findByText(/1 person updated/)).toBeInTheDocument();
    expect(net.calls.find((call) => call.key === bulkUpdateKey)?.input).toEqual({
      body: [{ publicId: peopleIds.colleague, status: "RESIGNED", terminationDate: "2026-10-31" }],
    });
  });

  it("asks for a return date and sends it only for the former employees selected", async () => {
    const roster = rosterBody([peopleIds.actor, peopleIds.colleague, peopleIds.owner]);
    roster.items[1] = personBody(peopleIds.colleague, {
      status: "RESIGNED",
      terminationDate: "2025-03-31",
    });
    const net = renderRoster({ roster });
    net.on(bulkUpdateKey, () => ({
      status: 200,
      body: { success: [personBody(peopleIds.colleague), personBody(peopleIds.owner)], errors: [] },
    }));
    fireEvent.click(await screen.findByRole("checkbox", { name: "Select Omar Nabil" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Select Laila Hassan" }));
    fireEvent.click(screen.getByRole("combobox", { name: "New status" }));
    fireEvent.click(await screen.findByRole("option", { name: "Active" }));

    const apply = screen.getByRole("button", { name: "Change status" });
    expect(screen.getByText("After the latest leaving date selected (31 Mar 2025).")).toBeVisible();
    fireEvent.change(screen.getByLabelText("Return date"), { target: { value: "2025-03-31" } });
    expect(apply).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Return date"), { target: { value: "2025-09-01" } });
    fireEvent.click(apply);
    fireEvent.click(
      within(await screen.findByRole("dialog")).getByRole("button", { name: "Change status" }),
    );

    expect(await screen.findByText(/2 people updated/)).toBeInTheDocument();
    expect(net.calls.find((call) => call.key === bulkUpdateKey)?.input).toEqual({
      body: [
        {
          publicId: peopleIds.colleague,
          status: "ACTIVE",
          hireDate: "2025-09-01",
          terminationDate: null,
        },
        { publicId: peopleIds.owner, status: "ACTIVE", terminationDate: null },
      ],
    });
  });

  it("sends one leaving note with a move to a former status", async () => {
    const net = renderRoster();
    net.on(bulkUpdateKey, () => ({
      status: 200,
      body: { success: [personBody(peopleIds.colleague)], errors: [] },
    }));
    fireEvent.click(await screen.findByRole("checkbox", { name: "Select Omar Nabil" }));
    fireEvent.click(screen.getByRole("combobox", { name: "New status" }));
    fireEvent.click(await screen.findByRole("option", { name: "Terminated" }));
    fireEvent.change(screen.getByLabelText("Termination date"), {
      target: { value: "2026-10-31" },
    });
    fireEvent.change(screen.getByLabelText("Leaving note"), {
      target: { value: " Restructuring " },
    });
    fireEvent.click(screen.getByRole("button", { name: "Change status" }));
    fireEvent.click(
      within(await screen.findByRole("dialog")).getByRole("button", { name: "Change status" }),
    );

    expect(await screen.findByText(/1 person updated/)).toBeInTheDocument();
    expect(net.calls.find((call) => call.key === bulkUpdateKey)?.input).toEqual({
      body: [
        {
          publicId: peopleIds.colleague,
          status: "TERMINATED",
          terminationDate: "2026-10-31",
          terminationNote: "Restructuring",
        },
      ],
    });
  });

  it("explains a bulk removal refused for the last usable Owner", async () => {
    const net = renderRoster({
      roster: {
        ...rosterBody([peopleIds.colleague]),
        items: [personBody(peopleIds.colleague), personBody(peopleIds.owner, lastUsableOwner)],
      },
    });
    net.on(bulkDeleteKey, () => ({
      status: 200,
      body: {
        success: [{ publicId: peopleIds.colleague }],
        errors: [{ index: 1, publicId: peopleIds.owner, error: "bulk-error-canary" }],
      },
    }));
    fireEvent.click(await screen.findByRole("checkbox", { name: "Select Omar Nabil" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Select Laila Hassan" }));
    fireEvent.click(screen.getByRole("button", { name: "Delete selected" }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.change(within(dialog).getByLabelText("Type 2 to confirm"), {
      target: { value: "2" },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "Delete selected" }));
    const summary = await screen.findByRole("alert");
    expect(summary).toHaveTextContent(
      "Laila Hassan: This change would leave the Company without a usable Owner. Transfer ownership first.",
    );
    expect(summary).not.toHaveTextContent("Omar Nabil");
  });

  it("requires the typed count before a bulk delete and never retries it", async () => {
    const net = renderRoster();
    net.on(bulkDeleteKey, () => {
      throw new TypeError("Failed to fetch");
    });
    fireEvent.click(await screen.findByRole("checkbox", { name: "Select Omar Nabil" }));
    fireEvent.click(screen.getByRole("button", { name: "Delete selected" }));
    const dialog = await screen.findByRole("dialog");
    const confirm = within(dialog).getByRole("button", { name: "Delete selected" });
    expect(confirm).toBeDisabled();
    fireEvent.change(within(dialog).getByLabelText("Type 1 to confirm"), {
      target: { value: "1" },
    });
    fireEvent.click(confirm);
    expect(
      await screen.findByText(
        "We could not confirm the change. The page was refreshed; check the result before trying again.",
      ),
    ).toBeInTheDocument();
    expect(net.count(bulkDeleteKey)).toBe(1);
    await waitFor(() => expect(net.count(listKey)).toBeGreaterThanOrEqual(2));
  });

  /**
   * @given The Company roster in READ_ONLY, FROZEN or MAINTENANCE access mode.
   * @when The roster loads and a person is selected.
   * @then The roster stays readable, and both Add person and Delete selected are disabled.
   */
  it.each(["READ_ONLY", "FROZEN", "MAINTENANCE"])(
    "keeps the roster readable but commands disabled in %s",
    async (mode) => {
      renderRoster({ mode });
      await waitFor(() =>
        expect(screen.getByRole("button", { name: "Add person" })).toBeDisabled(),
      );
      fireEvent.click(await screen.findByRole("checkbox", { name: "Select Omar Nabil" }));
      expect(screen.getByRole("button", { name: "Delete selected" })).toBeDisabled();
    },
  );

  it("hides commands and selection the identity is not granted", async () => {
    renderRoster({ permissions: ["users:read"] });
    await screen.findByRole("link", { name: "Omar Nabil" });
    expect(screen.queryByRole("checkbox")).toBeNull();
    expect(screen.queryByRole("button", { name: "Add person" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Add several" })).toBeNull();
  });

  it("distinguishes an empty roster from no filtered matches", async () => {
    renderRoster({ roster: rosterBody([]), search: { q: "zzz" } });
    expect(await screen.findByText("No one matches these filters.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Clear filters" }));
    expect(navigations).toEqual([{ to: "/company/people", search: {} }]);
  });

  it("escalates a malformed page read to the contract-unavailable state", async () => {
    renderRoster({ roster: { items: [{ publicId: "x" }], meta: {} } });
    expect(
      await screen.findByText(
        "This information is temporarily unavailable. Actions that depend on it are paused.",
      ),
    ).toBeInTheDocument();
  });

  it("maps a declared bulk refusal to safe copy and refreshes authority", async () => {
    const net = renderRoster();
    net.on(bulkDeleteKey, () => ({ status: 403, body: problemBody(403) }));
    net.on("GET /api/v1/company/me", () => ({
      status: 200,
      body: companySessionFixture({ publicId: peopleIds.actor, permissions: ["users:read"] }).user,
    }));
    fireEvent.click(await screen.findByRole("checkbox", { name: "Select Omar Nabil" }));
    fireEvent.click(screen.getByRole("button", { name: "Delete selected" }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.change(within(dialog).getByLabelText("Type 1 to confirm"), {
      target: { value: "1" },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "Delete selected" }));
    expect(
      await screen.findByText(
        "You can no longer make this change. Your access and this record were refreshed.",
      ),
    ).toBeInTheDocument();
    await waitFor(() => expect(net.count("GET /api/v1/company/me")).toBe(1));
    await waitFor(() => expect(screen.queryByRole("checkbox")).toBeNull());
  });
});

describe("Bulk assignment change", () => {
  const auditor = {
    publicId: "d2b3c4d5-e6f7-4081-9a2b-c3d4e5f60718",
    name: "Auditor",
    nameLanguage: "en" as const,
    secondName: null,
  };
  const at = "2026-04-01T00:00:00.000Z";

  it("moves everyone chosen to one Job from one effective date and names who was refused", async () => {
    const net = renderRoster();
    net.on("GET /api/v1/company/jobs", () => ({
      status: 200,
      body: { items: [{ ...auditor, createdAt: at, updatedAt: at }] },
    }));
    net.on("GET /api/v1/company/branches", () => ({ status: 200, body: { items: [] } }));
    net.on("GET /api/v1/company/departments", () => ({ status: 200, body: { items: [] } }));
    net.on(bulkUpdateKey, () => ({
      status: 200,
      body: {
        success: [personBody(peopleIds.colleague)],
        errors: [{ index: 1, publicId: peopleIds.owner, error: "bulk-error-canary" }],
      },
    }));
    fireEvent.click(await screen.findByRole("checkbox", { name: "Select Omar Nabil" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Select Laila Hassan" }));
    fireEvent.click(screen.getByRole("button", { name: "Change assignment" }));

    const dialog = within(await screen.findByRole("dialog"));
    const apply = dialog.getByRole("button", { name: "Apply change" });
    expect(apply).toBeDisabled();
    expect(dialog.getByRole("img", { name: "About the effective date" })).toBeInTheDocument();
    const job = dialog.getByRole("combobox", { name: "Job" });
    await waitFor(() => expect(job).toBeEnabled());
    fireEvent.click(job);
    fireEvent.click(await screen.findByRole("option", { name: "Auditor" }));
    fireEvent.change(dialog.getByLabelText("Effective from"), { target: { value: "2026-03-01" } });
    fireEvent.click(apply);

    expect(await screen.findByText(/1 person's assignment changed/)).toBeInTheDocument();
    expect(within(screen.getByRole("alert")).getByText("Laila Hassan")).toBeInTheDocument();
    expect(screen.queryByText("bulk-error-canary")).not.toBeInTheDocument();
    expect(net.calls.find((call) => call.key === bulkUpdateKey)?.input).toEqual({
      body: [
        {
          publicId: peopleIds.colleague,
          jobPublicId: auditor.publicId,
          assignmentEffectiveDate: "2026-03-01",
        },
        {
          publicId: peopleIds.owner,
          jobPublicId: auditor.publicId,
          assignmentEffectiveDate: "2026-03-01",
        },
      ],
    });
  });

  /**
   * @given An Arabic reader changing assignments, with jobs with and without Arabic names.
   * @when The Job choice is opened.
   * @then Each job shows Arabic where it exists and its existing name otherwise, sorted by what is shown.
   */
  it("names the choices in the reader's language", async () => {
    usePreferencesStore.setState({ locale: "ar" });
    const net = renderRoster();
    net.on("GET /api/v1/company/jobs", () => ({
      status: 200,
      body: {
        items: [
          { ...auditor, createdAt: at, updatedAt: at },
          {
            ...auditor,
            publicId: peopleIds.managerRole,
            name: "Driver",
            secondName: "سائق",
            createdAt: at,
            updatedAt: at,
          },
        ],
      },
    }));
    net.on("GET /api/v1/company/branches", () => ({ status: 200, body: { items: [] } }));
    net.on("GET /api/v1/company/departments", () => ({ status: 200, body: { items: [] } }));
    fireEvent.click(await screen.findByRole("checkbox", { name: "Select Omar Nabil" }));
    fireEvent.click(screen.getByRole("button", { name: "Change assignment" }));

    const job = within(await screen.findByRole("dialog")).getByRole("combobox", { name: "Job" });
    await waitFor(() => expect(job).toBeEnabled());
    fireEvent.click(job);

    const options = await screen.findAllByRole("option");
    expect(options.slice(2).map((option) => option.textContent)).toEqual(["سائق", "Auditor"]);
  });
});

describe("Company roster Job Titles", () => {
  const accountant = {
    publicId: "c1a2b3c4-d5e6-4f70-8a91-b2c3d4e5f607",
    name: "Accountant",
    nameLanguage: "en" as const,
    secondName: "محاسب",
    deleted: true,
  };

  /**
   * @given A person with a Level and a deleted Job, read in Arabic.
   * @when The roster is shown.
   * @then Their Job Title is under their name, marked deleted after the whole title.
   */
  it("shows each person's Job Title", async () => {
    usePreferencesStore.setState({ locale: "ar" });
    await i18next.changeLanguage("ar");
    renderRoster({
      roster: {
        ...rosterBody([]),
        items: [
          personBody(peopleIds.colleague, {
            level: { ...seniorLevel, deleted: false },
            job: accountant,
          }),
        ],
      },
    });
    const table = await screen.findByRole("table");
    const name = within(table).getByRole("link", { name: "Omar Nabil" }).closest("td");
    await waitFor(() => expect(name?.textContent).toBe("Omar Nabilمحاسب خبيرمحذوف"));
    await i18next.changeLanguage("en");
  });

  /**
   * @given A support operator, whose changes to assignment fields are all refused.
   * @when People are selected.
   * @then Changing their assignment is not offered.
   */
  it("offers no assignment change to a support operator", async () => {
    renderRoster({ delegated: true });
    fireEvent.click(await screen.findByRole("checkbox", { name: "Select Omar Nabil" }));
    expect(screen.getByRole("region", { name: "Selected people" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Change assignment" })).toBeNull();
  });

  /**
   * @given Someone changing assignments who may not read Levels, or whose Level list fails.
   * @when The dialog opens.
   * @then There is no Level choice without permission, and a failure is said.
   */
  it.each([
    [[], null],
    [["company-levels:read"], "Levels could not be loaded"],
  ])("handles an unreadable Level list with %j", async (extra, message) => {
    const net = renderRoster({ permissions: [...manager, ...extra] });
    net.on("GET /api/v1/company/levels", () => ({ status: 500, body: problemBody(500) }));
    for (const catalog of ["branches", "departments", "jobs"])
      net.on(`GET /api/v1/company/${catalog}`, () => ({ status: 200, body: { items: [] } }));
    fireEvent.click(await screen.findByRole("checkbox", { name: "Select Omar Nabil" }));
    fireEvent.click(screen.getByRole("button", { name: "Change assignment" }));
    const dialog = within(await screen.findByRole("dialog"));

    if (message === null) expect(dialog.queryByRole("combobox", { name: "Level" })).toBeNull();
    else expect(await dialog.findByText(message)).toBeInTheDocument();
  });

  /**
   * @given People chosen for one assignment change, and Levels ranked in an order that is not alphabetical.
   * @when A Level is picked and applied.
   * @then The choices keep the ranking and everyone gets that Level.
   */
  it("moves everyone chosen to one Level", async () => {
    const trainee = {
      ...seniorLevel,
      publicId: "a1b2c3d4-0000-4a1b-8c2d-000000000002",
      name: "Trainee",
    };
    const net = renderRoster({ permissions: [...manager, "company-levels:read"] });
    net.on("GET /api/v1/company/levels", () => ({
      status: 200,
      body: levelListBody(trainee, seniorLevel),
    }));
    for (const catalog of ["branches", "departments", "jobs"])
      net.on(`GET /api/v1/company/${catalog}`, () => ({ status: 200, body: { items: [] } }));
    net.on(bulkUpdateKey, () => ({
      status: 200,
      body: { success: [personBody(peopleIds.colleague)], errors: [] },
    }));
    fireEvent.click(await screen.findByRole("checkbox", { name: "Select Omar Nabil" }));
    fireEvent.click(screen.getByRole("button", { name: "Change assignment" }));
    const dialog = within(await screen.findByRole("dialog"));
    const level = dialog.getByRole("combobox", { name: "Level" });
    await waitFor(() => expect(level).toBeEnabled());
    fireEvent.click(level);
    const options = await screen.findAllByRole("option");
    expect(options.slice(2).map((option) => option.textContent)).toEqual(["Trainee", "Senior"]);
    fireEvent.click(screen.getByRole("option", { name: "Senior" }));
    fireEvent.click(dialog.getByRole("button", { name: "Apply change" }));

    await waitFor(() => expect(net.count(bulkUpdateKey)).toBe(1));
    expect(net.calls.find((call) => call.key === bulkUpdateKey)?.input).toEqual({
      body: [{ publicId: peopleIds.colleague, levelPublicId: seniorLevel.publicId }],
    });
    // Holder counts changed, so the Level list is read again.
    expect(net.count("GET /api/v1/company/levels")).toBe(2);
  });
});
