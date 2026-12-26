import { afterEach, beforeEach, describe, expect, it, vi } from "bun:test";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

import { useCompanySession } from "@/shared/auth";

import { companySessionFixture } from "../../../../test/audience-fixtures";
import { accessPolicyBody } from "../../../../test/company-organization-fixtures";
import { operationNetwork } from "../../../../test/operation-request-mock";
import "../../../../test/router-mock";
import { CreatePersonDialog } from "./create-person-dialog";

/** 21:30 UTC on 1 March: already 2 March in Dubai, still 1 March in New York. */
const lateEvening = new Date("2026-03-01T21:30:00Z");
const at = "2026-01-01T00:00:00.000Z";
const branch = (publicId: string, name: string, timeZone: string | null) => ({
  publicId,
  name,
  nameLanguage: "en" as const,
  secondName: null,
  streetAddress: null,
  city: name,
  country: "Egypt",
  timeZone,
  createdAt: at,
  updatedAt: at,
});
const dubai = branch("b1d67fb0-9562-4d94-a6d4-dce8e3ac17b6", "Dubai", "Asia/Dubai");
const cairo = branch("a0d67fb0-9562-4d94-a6d4-dce8e3ac17b6", "Cairo", null);

function renderDialog() {
  const net = operationNetwork.install();
  net.on("GET /api/v1/company/access-policy", () => ({
    status: 200,
    body: accessPolicyBody("NORMAL"),
  }));
  net.on("GET /api/v1/company/users/generate-code", () => ({
    status: 200,
    body: { employeeCode: "EMP-9" },
  }));
  net.on("GET /api/v1/company/branches", () => ({ status: 200, body: { items: [dubai, cairo] } }));
  useCompanySession.getState().setSession(
    companySessionFixture({
      permissions: ["users:create", "company-branches:read", "company-access-policies:read"],
      companyTimeZone: "America/New_York",
      displayTimeZone: "Asia/Tokyo",
    }),
  );
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <CreatePersonDialog open onClose={() => undefined} />
    </QueryClientProvider>,
  );
  return within(screen.getByRole("dialog"));
}

async function pickBranch(dialog: ReturnType<typeof within>, option: RegExp | string) {
  const picker = dialog.getByRole("combobox", { name: "Branch" });
  await waitFor(() => expect(picker).toBeEnabled());
  fireEvent.click(picker);
  fireEvent.click(await screen.findByRole("option", { name: option }));
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(lateEvening);
});

afterEach(() => {
  vi.useRealTimers();
  cleanup();
  useCompanySession.getState().clearSession();
});

describe("Hire date default", () => {
  it("is today in the picked Branch's timezone, else the Company's", async () => {
    const dialog = renderDialog();
    const hireDate = dialog.getByLabelText("Hire date");
    expect(hireDate).toHaveValue("2026-03-01");

    await pickBranch(dialog, /^Dubai/);
    expect(hireDate).toHaveValue("2026-03-02");

    await pickBranch(dialog, /^Cairo/);
    expect(hireDate).toHaveValue("2026-03-01");
  });

  it("keeps a date the person typed when the Branch changes", async () => {
    const dialog = renderDialog();
    const hireDate = dialog.getByLabelText("Hire date");
    fireEvent.change(hireDate, { target: { value: "2026-02-15" } });

    await pickBranch(dialog, /^Dubai/);
    expect(hireDate).toHaveValue("2026-02-15");
  });
});
