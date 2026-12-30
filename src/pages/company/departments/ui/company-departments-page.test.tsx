import { afterEach, describe, expect, it } from "bun:test";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

import { useCompanySession } from "@/shared/auth";

import { companySessionFixture } from "../../../../test/audience-fixtures";
import { accessPolicyBody } from "../../../../test/company-organization-fixtures";
import { problemBody } from "../../../../test/operation-fakes";
import { operationNetwork } from "../../../../test/operation-request-mock";
import { CompanyDepartmentsPage } from "./company-departments-page";

const department = {
  publicId: "a0d67fb0-9562-4d94-a6d4-dce8e3ac17b6",
  name: "Finance",
  nameLanguage: "en" as const,
  secondName: null,
  createdAt: "2026-04-01T00:00:00.000Z",
  updatedAt: "2026-04-01T00:00:00.000Z",
};

function renderDepartments(
  items: (Omit<typeof department, "secondName"> & { secondName: string | null })[],
) {
  operationNetwork.install();
  const network = operationNetwork.current;
  network.on("GET /api/v1/company/departments", () => ({ status: 200, body: { items } }));
  network.on("GET /api/v1/company/departments/{departmentPublicId}", () => ({
    status: 200,
    body: items[0],
  }));
  network.on("GET /api/v1/company/access-policy", () => ({
    status: 200,
    body: accessPolicyBody("NORMAL"),
  }));
  useCompanySession.getState().setSession(
    companySessionFixture({
      permissions: [
        "company-access-policies:read",
        "company-departments:read",
        "company-departments:create",
        "company-departments:update",
        "company-departments:delete",
      ],
    }),
  );
  const queries = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queries}>
      <CompanyDepartmentsPage />
    </QueryClientProvider>,
  );
  return network;
}

afterEach(() => {
  cleanup();
  useCompanySession.getState().clearSession();
});

describe("Company Departments", () => {
  it("creates a department and refreshes the list", async () => {
    const items: (typeof department)[] = [];
    const network = renderDepartments(items);
    network.on("POST /api/v1/company/departments", (input) => {
      expect(input).toEqual({ body: { name: "Finance" } });
      items.push(department);
      return { status: 201, body: department };
    });

    await screen.findByText("No departments yet");
    fireEvent.click(screen.getByRole("button", { name: "Add department" }));
    const dialog = screen.getByRole("dialog");
    fireEvent.change(within(dialog).getByLabelText("Department name"), {
      target: { value: " Finance " },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "Save department" }));
    expect(await screen.findByText("Department saved.")).toBeVisible();
    expect(await screen.findAllByText("Finance")).not.toHaveLength(0);
  });

  /**
   * @given A department just renamed, whose refetch has not ended.
   * @when It is opened again.
   * @then The form has the new name.
   */
  it("reopens a renamed department with its new name before the refetch ends", async () => {
    const network = renderDepartments([department]);
    network.on("PATCH /api/v1/company/departments/{departmentPublicId}", () => {
      network.on(
        "GET /api/v1/company/departments/{departmentPublicId}",
        () => new Promise(() => {}),
      );
      return { status: 200, body: { ...department, name: "Renamed" } };
    });

    const [edit] = await screen.findAllByRole("button", { name: "Edit" });
    await waitFor(() => expect(edit).toBeEnabled());
    fireEvent.click(edit);
    const name = await screen.findByLabelText("Department name");
    fireEvent.change(name, { target: { value: "Renamed" } });
    fireEvent.click(screen.getByRole("button", { name: "Save department" }));
    await screen.findByText("Department saved.");
    fireEvent.click(screen.getAllByRole("button", { name: "Edit" })[0]);

    expect(await screen.findByLabelText("Department name")).toHaveValue("Renamed");
  });

  it("explains how to resolve an assignment conflict when deleting", async () => {
    const network = renderDepartments([department]);
    network.on("DELETE /api/v1/company/departments/{departmentPublicId}", (input) => {
      expect(input).toEqual({ params: { departmentPublicId: department.publicId } });
      return { status: 409, body: problemBody(409) };
    });

    const [deleteButton] = await screen.findAllByRole("button", { name: "Delete" });
    fireEvent.click(deleteButton);
    const dialog = screen.getByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Delete" }));
    expect(
      await within(dialog).findByText("Reassign employees before deleting this department."),
    ).toBeVisible();
  });
});

describe("Company Departments in two languages", () => {
  const sales = {
    ...department,
    publicId: "b1d67fb0-9562-4d94-a6d4-dce8e3ac17b6",
    name: "Sales",
    secondName: "المبيعات",
  };

  async function openMissingName() {
    const [add] = await screen.findAllByRole("button", { name: "Add Arabic name for Finance" });
    fireEvent.click(add as HTMLElement);
    const dialog = screen.getByRole("dialog");
    const second = await within(dialog).findByLabelText("Arabic name (optional)");
    await waitFor(() => expect(second).toHaveFocus());
    return { dialog, second };
  }

  /**
   * @given A department without an Arabic name, and another holding one.
   * @when That name is added to the first from the list and refused as a duplicate.
   * @then The message is on the Arabic name.
   */
  it("marks the clashing Arabic name", async () => {
    const network = renderDepartments([department, sales]);
    network.on("PATCH /api/v1/company/departments/{departmentPublicId}", () => ({
      status: 409,
      body: problemBody(409),
    }));

    const { dialog, second } = await openMissingName();
    fireEvent.change(second, { target: { value: "المبيعات" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Save department" }));

    await waitFor(() =>
      expect(second).toHaveAccessibleDescription("A department with this name already exists."),
    );
  });
});

describe("A Department form whose save is refused as read-only", () => {
  /**
   * @given A form with something typed.
   * @when The save is refused because the Company no longer takes changes.
   * @then The form stays with what was typed, saving closed and the reason said.
   */
  it("keeps what was typed", async () => {
    const network = renderDepartments([]);
    await screen.findByText("No departments yet");
    fireEvent.click(await screen.findByRole("button", { name: "Add department" }));
    const dialog = screen.getByRole("dialog");
    await waitFor(() =>
      expect(within(dialog).getByRole("textbox", { name: /name/i })).toBeEnabled(),
    );
    fireEvent.change(within(dialog).getByLabelText("Department name"), {
      target: { value: "Legal" },
    });
    network.on("GET /api/v1/company/access-policy", () => ({
      status: 200,
      body: accessPolicyBody("READ_ONLY"),
    }));
    network.on("POST /api/v1/company/departments", () => ({
      status: 403,
      body: problemBody(403, { code: "COMPANY_ACCESS_DENIED", mode: "READ_ONLY" }),
    }));

    fireEvent.click(within(dialog).getByRole("button", { name: "Save department" }));

    await waitFor(() =>
      expect(within(dialog).getByRole("button", { name: "Save department" })).toBeDisabled(),
    );
    await waitFor(() => expect(network.count("GET /api/v1/company/access-policy")).toBe(2));
    expect(within(dialog).getByLabelText("Department name")).toHaveValue("Legal");
    expect(within(dialog).getByLabelText("Department name")).toBeEnabled();
    expect(
      within(dialog).getAllByText("Changes are paused for your company workspace.").length,
    ).toBeGreaterThan(0);
  });
});
