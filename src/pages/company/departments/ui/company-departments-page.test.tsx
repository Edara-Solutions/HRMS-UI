import { afterEach, describe, expect, it } from "bun:test";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";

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

function renderDepartments(items: (typeof department)[]) {
  operationNetwork.install();
  const network = operationNetwork.current;
  network.on("GET /api/v1/company/departments", () => ({ status: 200, body: { items } }));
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
