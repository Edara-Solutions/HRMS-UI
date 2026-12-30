import { afterEach, describe, expect, it, vi } from "bun:test";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

import { useCompanySession } from "@/shared/auth";

import { companySessionFixture } from "../../../../test/audience-fixtures";
import { accessPolicyBody } from "../../../../test/company-organization-fixtures";
import { problemBody } from "../../../../test/operation-fakes";
import { operationNetwork } from "../../../../test/operation-request-mock";
import { CompanyBranchesPage } from "./company-branches-page";

vi.mock("@/shared/ui/location-select-data", () => ({
  loadCountries: async () => [
    { id: 65, name: "Egypt" },
    { id: 233, name: "United States" },
    { id: 242, name: "Example Country" },
  ],
  loadStates: async (countryId: number) => {
    if (countryId === 65) return [{ id: 3235, name: "Cairo" }];
    if (countryId === 233) return [{ id: 1456, name: "California" }];
    return [];
  },
}));

const catalogRead = "GET /api/v1/company/branches";
const catalogCreate = "POST /api/v1/company/branches";
const branchRead = "GET /api/v1/company/branches/{branchPublicId}";
const branchUpdate = "PATCH /api/v1/company/branches/{branchPublicId}";
const branch = {
  publicId: "a0d67fb0-9562-4d94-a6d4-dce8e3ac17b6",
  name: "HQ",
  nameLanguage: "en" as const,
  secondName: null,
  streetAddress: null,
  city: "Cairo",
  country: "Egypt",
  timeZone: null as string | null,
  createdAt: "2026-04-01T00:00:00.000Z",
  updatedAt: "2026-04-01T00:00:00.000Z",
};

const supportDelegation = {
  accessSessionPublicId: "5d2f7b0e-31a4-4c55-9a0e-0d6f3c2b1a90",
  companyName: "Edara Labs",
  reason: "SUPPORT_REQUEST",
  scope: "CHANGE",
  expiresAt: "2099-01-01T00:00:00.000Z",
} as const;

type BranchRow = Omit<typeof branch, "secondName" | "streetAddress"> & {
  secondName: string | null;
  streetAddress: string | null;
};

function renderBranches(items: BranchRow[], mode = "NORMAL", delegated = false) {
  operationNetwork.install();
  const network = operationNetwork.current;
  network.on(catalogRead, () => ({ status: 200, body: { items } }));
  network.on(branchRead, () => ({ status: 200, body: items[0] }));
  network.on("GET /api/v1/company/access-policy", () => ({
    status: 200,
    body: accessPolicyBody(mode),
  }));
  useCompanySession.getState().setSession(
    companySessionFixture({
      permissions: [
        "company-access-policies:read",
        "company-branches:read",
        "company-branches:create",
        "company-branches:update",
      ],
      ...(delegated ? { delegation: supportDelegation } : {}),
    }),
  );
  const queries = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queries}>
      <CompanyBranchesPage />
    </QueryClientProvider>,
  );
  return network;
}

async function selectLocation(dialog: HTMLElement, label: string, value: string) {
  const trigger = within(dialog).getByLabelText(label);
  await waitFor(() => expect(trigger).toBeEnabled());
  fireEvent.click(trigger);
  fireEvent.click(await screen.findByRole("option", { name: value }));
}

async function openEdit() {
  const [editButton] = await screen.findAllByRole("button", { name: "Edit" });
  fireEvent.click(editButton);
  const dialog = screen.getByRole("dialog");
  await within(dialog).findByLabelText("Branch name");
  return dialog;
}

afterEach(() => {
  cleanup();
  useCompanySession.getState().clearSession();
});

describe("Company Branches", () => {
  it("creates a trimmed branch and updates the catalog", async () => {
    const items: (typeof branch)[] = [];
    const network = renderBranches(items);
    network.on(catalogCreate, (input) => {
      expect(input).toEqual({ body: { name: "HQ", city: "Cairo", country: "Egypt" } });
      items.push(branch);
      return { status: 201, body: branch };
    });

    await screen.findByText("No branches yet");
    fireEvent.click(screen.getByRole("button", { name: "Add branch" }));
    const dialog = screen.getByRole("dialog");
    fireEvent.change(within(dialog).getByLabelText("Branch name"), { target: { value: " HQ " } });
    expect(within(dialog).getByLabelText("State / region")).toBeDisabled();
    await selectLocation(dialog, "Country", "United States");
    await selectLocation(dialog, "State / region", "California");
    await selectLocation(dialog, "Country", "Egypt");
    expect(within(dialog).getByLabelText("State / region")).not.toHaveTextContent("California");
    await selectLocation(dialog, "State / region", "Cairo");
    fireEvent.click(within(dialog).getByRole("button", { name: "Save branch" }));
    expect(await screen.findByText("Branch saved.")).toBeInTheDocument();
    expect(await screen.findAllByText("HQ")).not.toHaveLength(0);
  });

  it("allows catalog reads and disables creation when the Company is read-only", async () => {
    renderBranches([branch], "READ_ONLY");
    expect(await screen.findAllByText("HQ")).not.toHaveLength(0);
    expect(screen.getByRole("button", { name: "Add branch" })).toBeDisabled();
  });

  it("allows entering a city when the selected country has no listed regions", async () => {
    const network = renderBranches([]);
    network.on(catalogCreate, (input) => {
      expect(input).toEqual({ body: { name: "HQ", city: "Capital", country: "Example Country" } });
      return { status: 201, body: { ...branch, city: "Capital", country: "Example Country" } };
    });
    await screen.findByText("No branches yet");
    fireEvent.click(screen.getByRole("button", { name: "Add branch" }));
    const dialog = screen.getByRole("dialog");
    fireEvent.change(within(dialog).getByLabelText("Branch name"), { target: { value: "HQ" } });
    await selectLocation(dialog, "Country", "Example Country");
    fireEvent.change(await within(dialog).findByPlaceholderText("Enter city"), {
      target: { value: "Capital" },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "Save branch" }));
    expect(await screen.findByText("Branch saved.")).toBeInTheDocument();
  });

  it("shows a saved city outside the region list and preserves it on a name-only edit", async () => {
    const saved = { ...branch, city: "New Cairo" };
    const network = renderBranches([saved]);
    network.on(branchUpdate, (input) => {
      expect(input).toEqual({
        params: { branchPublicId: branch.publicId },
        body: { name: "New HQ" },
      });
      return { status: 200, body: { ...saved, name: "New HQ" } };
    });

    const dialog = await openEdit();
    expect(within(dialog).getByLabelText("Country")).toHaveTextContent("Egypt");
    expect(within(dialog).getByLabelText("State / region")).toHaveTextContent("New Cairo");
    fireEvent.change(within(dialog).getByLabelText("Branch name"), { target: { value: "New HQ" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Save branch" }));
    expect(await screen.findByText("Branch saved.")).toBeInTheDocument();
  });

  /**
   * @given A branch just renamed, whose refetch has not ended.
   * @when It is opened again.
   * @then The form has the new name.
   */
  it("reopens a renamed branch with its new name before the refetch ends", async () => {
    const network = renderBranches([branch]);
    network.on("PATCH /api/v1/company/branches/{branchPublicId}", () => {
      network.on("GET /api/v1/company/branches/{branchPublicId}", () => new Promise(() => {}));
      return { status: 200, body: { ...branch, name: "Renamed" } };
    });

    const [edit] = await screen.findAllByRole("button", { name: "Edit" });
    await waitFor(() => expect(edit).toBeEnabled());
    fireEvent.click(edit);
    const name = await screen.findByLabelText("Branch name");
    fireEvent.change(name, { target: { value: "Renamed" } });
    fireEvent.click(screen.getByRole("button", { name: "Save branch" }));
    await screen.findByText("Branch saved.");
    fireEvent.click(screen.getAllByRole("button", { name: "Edit" })[0]);

    expect(await screen.findByLabelText("Branch name")).toHaveValue("Renamed");
  });

  /**
   * @given A branch a colleague renames after this reader last opened it.
   * @when It is opened again, and the name is typed over before the fresh record arrives.
   * @then The untouched second name follows the record and the typed name stays.
   */
  it("follows a colleague's rename when branch Edit is reopened", async () => {
    const network = renderBranches([branch]);
    const [edit] = await screen.findAllByRole("button", { name: "Edit" });
    await waitFor(() => expect(edit).toBeEnabled());
    fireEvent.click(edit);
    await screen.findByLabelText("Branch name");
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    const reply = Promise.withResolvers<{ status: number; body: unknown }>();
    network.on("GET /api/v1/company/branches/{branchPublicId}", () => reply.promise);

    fireEvent.click(screen.getAllByRole("button", { name: "Edit" })[0] as HTMLElement);
    const name = await screen.findByLabelText("Branch name");
    fireEvent.change(name, { target: { value: "Typed" } });
    reply.resolve({ status: 200, body: { ...branch, name: "Renamed", secondName: "محاسب" } });

    expect(await screen.findByLabelText("Arabic name (optional)")).toHaveValue("محاسب");
    expect(name).toHaveValue("Typed");
  });

  it("requires a new region after changing the country in Edit Branch", async () => {
    const network = renderBranches([branch]);
    network.on(branchUpdate, (input) => {
      expect(input).toEqual({
        params: { branchPublicId: branch.publicId },
        body: { country: "United States", city: "California" },
      });
      return { status: 200, body: { ...branch, country: "United States", city: "California" } };
    });

    const dialog = await openEdit();
    await selectLocation(dialog, "Country", "United States");
    fireEvent.click(within(dialog).getByRole("button", { name: "Save branch" }));
    expect(await within(dialog).findByText("Enter a value.")).toBeVisible();
    expect(network.count(branchUpdate)).toBe(0);
    await selectLocation(dialog, "State / region", "California");
    fireEvent.click(within(dialog).getByRole("button", { name: "Save branch" }));
    expect(await screen.findByText("Branch saved.")).toBeInTheDocument();
  });

  it("keeps the form open when a duplicate name is refused", async () => {
    const network = renderBranches([branch]);
    network.on(catalogCreate, () => ({ status: 409, body: problemBody(409) }));
    await screen.findAllByText("HQ");
    fireEvent.click(screen.getByRole("button", { name: "Add branch" }));
    const dialog = screen.getByRole("dialog");
    fireEvent.change(within(dialog).getByLabelText("Branch name"), { target: { value: "HQ" } });
    await selectLocation(dialog, "Country", "Egypt");
    await selectLocation(dialog, "State / region", "Cairo");
    fireEvent.click(within(dialog).getByRole("button", { name: "Save branch" }));
    expect(await within(dialog).findByRole("alert")).toHaveTextContent(
      "A branch with this name already exists.",
    );
  });
});

describe("Branch timezones", () => {
  const dubai = {
    ...branch,
    publicId: "b1d67fb0-9562-4d94-a6d4-dce8e3ac17b6",
    name: "Dubai",
    timeZone: "Asia/Dubai",
  };

  it("shows which Branches keep the Company timezone", async () => {
    renderBranches([branch, dubai]);
    const rows = await screen.findAllByRole("row");
    expect(rows.find((row) => row.textContent?.includes("HQ"))).toHaveTextContent(
      "Company timezone",
    );
    expect(rows.find((row) => row.textContent?.includes("Dubai"))).toHaveTextContent("Asia/Dubai");
  });

  it("applies one timezone to every Branch after naming how many change", async () => {
    const network = renderBranches([branch, dubai]);
    network.on("PUT /api/v1/company/branches/time-zone", () => ({
      status: 200,
      body: { changed: 1 },
    }));
    expect(
      await screen.findByRole("img", { name: "About applying one timezone to all branches" }),
    ).toBeVisible();
    fireEvent.click(await screen.findByRole("button", { name: "Apply one timezone to all" }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.click(within(dialog).getByRole("combobox", { name: "Timezone for all branches" }));
    fireEvent.change(screen.getByPlaceholderText("Search timezones"), {
      target: { value: "dubai" },
    });
    fireEvent.click(await screen.findByRole("option", { name: /^Asia\/Dubai \(UTC/ }));
    expect(within(dialog).getByText("1 of 2 branches will change.")).toBeVisible();
    fireEvent.click(within(dialog).getByRole("button", { name: "Apply to all branches" }));

    await waitFor(() =>
      expect(
        network.calls.find((call) => call.key === "PUT /api/v1/company/branches/time-zone")?.input,
      ).toEqual({ body: { timeZone: "Asia/Dubai" } }),
    );
  });

  it("keeps Branch timezones read-only during a support access session, and says why", async () => {
    renderBranches([branch, dubai], "NORMAL", true);
    expect(await screen.findByRole("button", { name: "Apply one timezone to all" })).toBeDisabled();
    expect(
      screen.getByText("Support access can read timezones but not change them."),
    ).toBeVisible();
    fireEvent.click(screen.getAllByRole("button", { name: "Edit" })[0] as HTMLElement);
    const dialog = await screen.findByRole("dialog");
    await waitFor(() =>
      expect(within(dialog).getByRole("combobox", { name: "Timezone" })).toBeDisabled(),
    );
  });
});

describe("Branch names and street address", () => {
  const giza = {
    ...branch,
    publicId: "b1d67fb0-9562-4d94-a6d4-dce8e3ac17b6",
    name: "Giza",
    secondName: "الجيزة",
  };

  /**
   * @given Another Branch holds Giza and its Arabic name.
   * @when That Arabic name is added to a Branch and refused as a duplicate.
   * @then The message is on the Arabic name.
   */
  it("marks the clashing Arabic name", async () => {
    const network = renderBranches([branch, giza]);
    network.on(branchUpdate, () => ({ status: 409, body: problemBody(409) }));

    const [add] = await screen.findAllByRole("button", { name: "Add Arabic name for HQ" });
    fireEvent.click(add as HTMLElement);
    const dialog = screen.getByRole("dialog");
    const second = await within(dialog).findByLabelText("Arabic name (optional)");
    await waitFor(() => expect(second).toHaveFocus());
    fireEvent.change(second, { target: { value: "الجيزة" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Save branch" }));

    await waitFor(() =>
      expect(second).toHaveAccessibleDescription("A branch with this name already exists."),
    );
  });

  /**
   * @given A new Branch with a street address.
   * @when It is saved.
   * @then The request carries the trimmed address.
   */
  it("creates a Branch with a street address", async () => {
    const network = renderBranches([]);
    network.on(catalogCreate, (input) => {
      expect(input).toEqual({
        body: { name: "HQ", city: "Cairo", country: "Egypt", streetAddress: "12 Nile Street" },
      });
      return { status: 201, body: branch };
    });
    await screen.findByText("No branches yet");
    fireEvent.click(screen.getByRole("button", { name: "Add branch" }));
    const dialog = screen.getByRole("dialog");
    fireEvent.change(within(dialog).getByLabelText("Branch name"), { target: { value: "HQ" } });
    await selectLocation(dialog, "Country", "Egypt");
    await selectLocation(dialog, "State / region", "Cairo");
    fireEvent.change(within(dialog).getByLabelText("Street address (optional)"), {
      target: { value: " 12 Nile Street " },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "Save branch" }));

    expect(await screen.findByText("Branch saved.")).toBeInTheDocument();
  });

  /**
   * @given A Branch with a street address.
   * @when The address is emptied and saved.
   * @then Only the address is sent, as null.
   */
  it("clears a street address", async () => {
    const network = renderBranches([{ ...branch, streetAddress: "12 Nile Street" }]);
    network.on(branchUpdate, (input) => {
      expect(input).toEqual({
        params: { branchPublicId: branch.publicId },
        body: { streetAddress: null },
      });
      return { status: 200, body: branch };
    });

    const dialog = await openEdit();
    fireEvent.change(within(dialog).getByLabelText("Street address (optional)"), {
      target: { value: "" },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "Save branch" }));

    expect(await screen.findByText("Branch saved.")).toBeInTheDocument();
  });

  /**
   * @given A read-only Company and a Branch with a street address.
   * @when The Branch is viewed.
   * @then The address is shown.
   */
  it("shows the street address in the read-only view", async () => {
    renderBranches([{ ...branch, streetAddress: "12 Nile Street" }], "READ_ONLY");
    const [view] = await screen.findAllByRole("button", { name: "View" });
    fireEvent.click(view as HTMLElement);

    expect(await screen.findByText("12 Nile Street")).toBeVisible();
  });
});

describe("A Branch form whose save is refused as read-only", () => {
  /**
   * @given A form with something typed.
   * @when The save is refused because the Company no longer takes changes.
   * @then The form stays with what was typed, saving closed and the reason said.
   */
  it("keeps what was typed", async () => {
    const network = renderBranches([branch]);
    const dialog = await openEdit();
    fireEvent.change(within(dialog).getByLabelText("Branch name"), {
      target: { value: "Head office" },
    });
    network.on("GET /api/v1/company/access-policy", () => ({
      status: 200,
      body: accessPolicyBody("READ_ONLY"),
    }));
    network.on("PATCH /api/v1/company/branches/{branchPublicId}", () => ({
      status: 403,
      body: problemBody(403, { code: "COMPANY_ACCESS_DENIED", mode: "READ_ONLY" }),
    }));

    fireEvent.click(within(dialog).getByRole("button", { name: "Save branch" }));

    await waitFor(() =>
      expect(within(dialog).getByRole("button", { name: "Save branch" })).toBeDisabled(),
    );
    await waitFor(() => expect(network.count("GET /api/v1/company/access-policy")).toBe(2));
    expect(within(dialog).getByLabelText("Branch name")).toHaveValue("Head office");
    expect(within(dialog).getByLabelText("Branch name")).toBeEnabled();
    expect(
      within(dialog).getAllByText("Changes are paused for your company workspace.").length,
    ).toBeGreaterThan(0);
  });
});
