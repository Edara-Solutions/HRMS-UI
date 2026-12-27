import { afterEach, describe, expect, it, vi } from "bun:test";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

import { useCompanySession } from "@/shared/auth";

import { companySessionFixture } from "../../../../test/audience-fixtures";
import { accessPolicyBody } from "../../../../test/company-organization-fixtures";
import {
  levelListBody,
  peopleIds,
  personBody,
  seniorLevel,
} from "../../../../test/company-people-fixtures";
import { operationNetwork } from "../../../../test/operation-request-mock";
import { BulkAddDialog } from "./bulk-add-dialog";

const at = "2026-04-01T00:00:00.000Z";
const recruiter = {
  publicId: "d2b3c4d5-e6f7-4081-9a2b-c3d4e5f60718",
  name: "Recruiter",
  nameLanguage: "en" as const,
  secondName: null,
};

function renderBulkAdd(permissions: string[], companyTimeZone = "UTC") {
  const net = operationNetwork.install();
  net.on("GET /api/v1/company/jobs", () => ({
    status: 200,
    body: { items: [{ ...recruiter, createdAt: at, updatedAt: at }] },
  }));
  net.on("GET /api/v1/company/levels", () => ({
    status: 200,
    body: levelListBody(seniorLevel),
  }));
  net.on("GET /api/v1/company/access-policy", () => ({
    status: 200,
    body: accessPolicyBody("NORMAL"),
  }));
  net.on("POST /api/v1/company/users/bulk", () => ({
    status: 201,
    body: { success: [personBody(peopleIds.colleague), personBody(peopleIds.owner)], errors: [] },
  }));
  useCompanySession.getState().setSession(
    companySessionFixture({
      publicId: peopleIds.actor,
      companyTimeZone,
      permissions: ["users:create", "company-access-policies:read", ...permissions],
    }),
  );
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <BulkAddDialog open onClose={() => {}} />
    </QueryClientProvider>,
  );
  return net;
}

afterEach(() => {
  cleanup();
  useCompanySession.getState().clearSession();
});

const pasted = "Omar, Nabil, omar@edara.test\nLaila, Hassan, laila@edara.test";

describe("Bulk add people", () => {
  it("gives everyone in the list the chosen job", async () => {
    const net = renderBulkAdd(["company-jobs:read"]);
    const job = await screen.findByRole("combobox", { name: "Job" });
    await waitFor(() => expect(job).toBeEnabled());
    fireEvent.click(job);
    fireEvent.click(await screen.findByRole("option", { name: "Recruiter" }));
    fireEvent.change(screen.getByLabelText("People"), { target: { value: pasted } });
    fireEvent.click(screen.getByRole("button", { name: "Add people" }));

    await waitFor(() => expect(net.count("POST /api/v1/company/users/bulk")).toBe(1));
    const body = requestRows(net.calls.find((call) => call.key.startsWith("POST"))?.input);
    expect(body.map((row) => row.jobPublicId)).toEqual([recruiter.publicId, recruiter.publicId]);
  });

  /**
   * @given A list of new people and a readable Level list.
   * @when A Level is chosen and the list is added.
   * @then Everyone in the list gets that Level.
   */
  it("gives everyone in the list the chosen level", async () => {
    const net = renderBulkAdd(["company-levels:read"]);
    const level = await screen.findByRole("combobox", { name: "Level" });
    await waitFor(() => expect(level).toBeEnabled());
    expect(level).toHaveAccessibleDescription(
      "Optional. Everyone in this list gets the selected level.",
    );
    fireEvent.click(level);
    fireEvent.click(await screen.findByRole("option", { name: "Senior" }));
    fireEvent.change(screen.getByLabelText("People"), { target: { value: pasted } });
    fireEvent.click(screen.getByRole("button", { name: "Add people" }));

    await waitFor(() => expect(net.count("POST /api/v1/company/users/bulk")).toBe(1));
    const body = requestRows(net.calls.find((call) => call.key.startsWith("POST"))?.input);
    expect(body.map((row) => row.levelPublicId)).toEqual([
      seniorLevel.publicId,
      seniorLevel.publicId,
    ]);
  });

  it("sends no job when none is chosen or the catalog is not readable", async () => {
    const net = renderBulkAdd([]);
    expect(screen.queryByRole("combobox", { name: "Job" })).toBeNull();
    fireEvent.change(screen.getByLabelText("People"), { target: { value: pasted } });
    fireEvent.click(screen.getByRole("button", { name: "Add people" }));

    await waitFor(() => expect(net.count("POST /api/v1/company/users/bulk")).toBe(1));
    const body = requestRows(net.calls.find((call) => call.key.startsWith("POST"))?.input);
    expect(body.every((row) => !("jobPublicId" in row))).toBe(true);
  });

  it("starts everyone in the list on the hire date given", async () => {
    const net = renderBulkAdd([]);
    fireEvent.change(screen.getByLabelText("People"), { target: { value: pasted } });
    fireEvent.change(screen.getByLabelText("Hire date"), { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: "Add people" }));
    expect(await screen.findByText("Enter the hire date for everyone in the list.")).toBeVisible();
    expect(net.count("POST /api/v1/company/users/bulk")).toBe(0);

    fireEvent.change(screen.getByLabelText("Hire date"), { target: { value: "2026-12-01" } });
    fireEvent.click(screen.getByRole("button", { name: "Add people" }));

    await waitFor(() => expect(net.count("POST /api/v1/company/users/bulk")).toBe(1));
    const body = requestRows(net.calls.find((call) => call.key.startsWith("POST"))?.input);
    expect(body.map((row) => row.hireDate)).toEqual(["2026-12-01", "2026-12-01"]);
  });
});

function requestRows(input: unknown): Array<Record<string, unknown>> {
  if (typeof input !== "object" || input === null || !("body" in input)) return [];
  return Array.isArray(input.body) ? input.body : [];
}

describe("Bulk add hire date", () => {
  it("defaults to today in the Company timezone", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    // 21:30 UTC on 1 March is already 2 March in Dubai.
    vi.setSystemTime(new Date("2026-03-01T21:30:00Z"));
    try {
      renderBulkAdd([], "Asia/Dubai");
      expect(screen.getByLabelText("Hire date")).toHaveValue("2026-03-02");
    } finally {
      vi.useRealTimers();
    }
  });
});
