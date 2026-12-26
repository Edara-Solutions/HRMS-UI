import { afterEach, describe, expect, it } from "bun:test";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

import { useCompanySession } from "@/shared/auth";

import { companySessionFixture } from "../../../../test/audience-fixtures";
import { accessPolicyBody } from "../../../../test/company-organization-fixtures";
import { problemBody } from "../../../../test/operation-fakes";
import { operationNetwork } from "../../../../test/operation-request-mock";
import { CompanyJobsPage } from "./company-jobs-page";

const at = "2026-04-01T00:00:00.000Z";
const accountant = {
  publicId: "a0d67fb0-9562-4d94-a6d4-dce8e3ac17b6",
  name: "Accountant",
  nameLanguage: "en" as const,
  secondName: null,
  createdAt: at,
  updatedAt: at,
};

function renderJobs(items: (typeof accountant)[], permissions: string[] = []) {
  operationNetwork.install();
  const network = operationNetwork.current;
  network.on("GET /api/v1/company/jobs", () => ({ status: 200, body: { items } }));
  network.on("GET /api/v1/company/jobs/{jobPublicId}", () => ({ status: 200, body: accountant }));
  network.on("GET /api/v1/company/access-policy", () => ({
    status: 200,
    body: accessPolicyBody("NORMAL"),
  }));
  useCompanySession.getState().setSession(
    companySessionFixture({
      permissions: [
        "company-access-policies:read",
        "company-jobs:read",
        "company-jobs:create",
        "company-jobs:update",
        "company-jobs:delete",
        ...permissions,
      ],
    }),
  );
  const queries = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queries}>
      <CompanyJobsPage />
    </QueryClientProvider>,
  );
  return network;
}

afterEach(() => {
  cleanup();
  useCompanySession.getState().clearSession();
});

describe("Company Jobs", () => {
  it("creates a job and refreshes the list", async () => {
    const items: (typeof accountant)[] = [];
    const network = renderJobs(items);
    network.on("POST /api/v1/company/jobs", (input) => {
      expect(input).toEqual({ body: { name: "Accountant" } });
      items.push(accountant);
      return { status: 201, body: accountant };
    });

    await screen.findByText("No jobs yet");
    const add = screen.getByRole("button", { name: "Add job" });
    await waitFor(() => expect(add).toBeEnabled());
    fireEvent.click(add);
    const dialog = screen.getByRole("dialog");
    fireEvent.change(within(dialog).getByLabelText("Job name"), {
      target: { value: " Accountant " },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "Save job" }));

    expect(await screen.findByText("Job saved.")).toBeVisible();
    expect(await screen.findAllByText("Accountant")).not.toHaveLength(0);
  });

  it("shows a duplicate name on the name field and keeps the dialog open", async () => {
    const network = renderJobs([accountant]);
    network.on("POST /api/v1/company/jobs", () => ({ status: 409, body: problemBody(409) }));

    const add = await screen.findByRole("button", { name: "Add job" });
    await waitFor(() => expect(add).toBeEnabled());
    fireEvent.click(add);
    const dialog = screen.getByRole("dialog");
    const name = within(dialog).getByLabelText("Job name");
    fireEvent.change(name, { target: { value: "accountant" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Save job" }));

    expect(await within(dialog).findByText("A job with this name already exists.")).toBeVisible();
    await waitFor(() => expect(name).toHaveAttribute("aria-invalid", "true"));
    expect(screen.getByRole("dialog")).toBeVisible();
  });

  it("renames a job by sending only the corrected name", async () => {
    const network = renderJobs([accountant]);
    network.on("PATCH /api/v1/company/jobs/{jobPublicId}", (input) => {
      expect(input).toEqual({
        params: { jobPublicId: accountant.publicId },
        body: { name: "Senior Accountant" },
      });
      return { status: 200, body: { ...accountant, name: "Senior Accountant" } };
    });

    const [edit] = await screen.findAllByRole("button", { name: "Edit" });
    await waitFor(() => expect(edit).toBeEnabled());
    fireEvent.click(edit);
    const dialog = screen.getByRole("dialog");
    const name = await within(dialog).findByLabelText("Job name");
    fireEvent.change(name, { target: { value: "Senior Accountant" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Save job" }));

    expect(await screen.findByText("Job saved.")).toBeVisible();
  });

  it("explains that current employees block deletion", async () => {
    const network = renderJobs([accountant]);
    network.on("DELETE /api/v1/company/jobs/{jobPublicId}", (input) => {
      expect(input).toEqual({ params: { jobPublicId: accountant.publicId } });
      return { status: 409, body: problemBody(409) };
    });

    const [remove] = await screen.findAllByRole("button", { name: "Delete" });
    await waitFor(() => expect(remove).toBeEnabled());
    fireEvent.click(remove);
    const dialog = screen.getByRole("dialog");
    expect(
      within(dialog).getByText(
        "Delete Accountant from the job catalog? Former employees keep it on their records.",
      ),
    ).toBeVisible();
    fireEvent.click(within(dialog).getByRole("button", { name: "Delete" }));

    expect(
      await within(dialog).findByText("Reassign current employees before deleting this job."),
    ).toBeVisible();
  });
});
