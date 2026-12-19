import { afterEach, describe, expect, it, vi } from "bun:test";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

import { platformLeadOperations as operations } from "@/shared/api";
import { usePlatformSession } from "@/shared/auth";

import { platformSessionFixture } from "../../../../test/audience-fixtures";
import { problemBody } from "../../../../test/operation-fakes";
import { operationNetwork } from "../../../../test/operation-request-mock";
import {
  contactBody,
  leadBody,
  leadIds,
  leadListBody,
  leadPermissions,
  pageMeta,
} from "../../../../test/platform-lead-fixtures";
import { navigations } from "../../../../test/router-mock";
import { PlatformLeadsPage } from "./crm-leads-page";

vi.mock("@/shared/ui/location-select-data", () => ({
  loadCountries: async () => [{ id: 65, name: "Egypt" }],
  loadStates: async () => [{ id: 3235, name: "Cairo Governorate" }],
}));

vi.mock("@/shared/api/transport/operation-request", async (original) => {
  const actual =
    await original<
      Pick<typeof import("@/shared/api"), "executeOperationRequest" | "OperationRefusal">
    >();
  return {
    ...actual,
    executeOperationRequest: (client: never, operation: never, input: unknown) =>
      operationNetwork.current.execute(client, operation, input, actual.OperationRefusal),
  };
});
function open(reply: unknown = leadListBody(), status = 200, permissions = leadPermissions) {
  const net = operationNetwork.install();
  usePlatformSession.getState().setSession(platformSessionFixture({ permissions }));
  net.on(operations.leads.key, () => ({ status, body: reply }));
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <PlatformLeadsPage search={{ page: 1, pageSize: 10, isArchived: false }} />
    </QueryClientProvider>,
  );
  return net;
}
afterEach(() => {
  cleanup();
  usePlatformSession.getState().clearSession();
  navigations.length = 0;
});
describe("Lead registry", () => {
  it("reads the generated wrapped items and persists filters through page navigation", async () => {
    const net = open({ ...leadListBody(), meta: pageMeta(1, 2) });
    await screen.findAllByRole("link", { name: "Acme Lead" });
    expect(net.calls[0]).toMatchObject({
      audience: "platform",
      input: { query: { page: 1, pageSize: 10, isArchived: false } },
    });
    const pagination = screen.getByRole("navigation", { name: "Lead pages" });
    expect(within(pagination).getByRole("button", { name: "Previous" })).toBeDisabled();
    fireEvent.click(within(pagination).getByRole("button", { name: "Next" }));
    expect(navigations.at(-1)).toMatchObject({
      to: "/platform/leads",
      search: { page: 2, pageSize: 10, isArchived: false },
    });
    fireEvent.click(screen.getByRole("combobox", { name: "Records per page" }));
    fireEvent.click(screen.getByRole("option", { name: "20" }));
    expect(navigations.at(-1)).toMatchObject({
      to: "/platform/leads",
      search: { page: 1, pageSize: 20, isArchived: false },
    });
    fireEvent.click(screen.getByRole("combobox", { name: "Filter by status" }));
    fireEvent.click(screen.getByRole("option", { name: "Qualified" }));
    expect(navigations.at(-1)).toMatchObject({
      to: "/platform/leads",
      search: { status: "QUALIFIED", page: 1 },
    });
  });
  it("creates safe registry fields and a validated nested primary contact", async () => {
    const net = open();
    net.on(operations.create.key, () => ({
      status: 201,
      body: { lead: leadBody(), contacts: [contactBody()], meta: { duplicate: false } },
    }));
    await screen.findAllByRole("link", { name: "Acme Lead" });
    fireEvent.click(screen.getByRole("button", { name: "Create lead" }));
    const dialog = await screen.findByRole("dialog");
    const country = within(dialog).getByRole("combobox", { name: "Country" });
    const state = () => within(dialog).getByRole("combobox", { name: "State / Region" });
    expect(state()).toBeDisabled();
    await waitFor(() => expect(country).toBeEnabled());
    fireEvent.click(country);
    fireEvent.click(await screen.findByRole("option", { name: "Egypt" }));
    await waitFor(() => expect(state()).toBeEnabled());
    fireEvent.click(state());
    fireEvent.click(await screen.findByRole("option", { name: "Cairo Governorate" }));
    fireEvent.change(within(dialog).getByLabelText("Company name"), {
      target: { value: "New Lead" },
    });
    fireEvent.change(within(dialog).getByLabelText("Contact name"), { target: { value: "Owner" } });
    fireEvent.change(within(dialog).getByLabelText("Contact email"), {
      target: { value: "invalid" },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "Create lead" }));
    expect(net.count(operations.create.key)).toBe(0);
    expect(within(dialog).getByRole("alert")).toBeInTheDocument();
    fireEvent.change(within(dialog).getByLabelText("Contact email"), {
      target: { value: "owner@example.test" },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "Create lead" }));
    await waitFor(() => expect(net.count(operations.create.key)).toBe(1));
    expect(net.calls.find((call) => call.key === operations.create.key)?.input).toEqual({
      body: {
        companyName: "New Lead",
        country: "Egypt",
        city: "Cairo Governorate",
        companySizeRange: "5_TO_20",
        source: "CRM",
        status: "NEW",
        primaryContact: { name: "Owner", email: "owner@example.test", isPrimary: true },
      },
    });
    await waitFor(() =>
      expect(navigations.at(-1)).toMatchObject({
        to: "/platform/leads/$publicId",
        params: { publicId: leadIds.lead },
      }),
    );
  });
  it("explains a normalized duplicate before navigating to the existing lead", async () => {
    const net = open();
    net.on(operations.create.key, () => ({
      status: 201,
      body: { lead: leadBody(), contacts: [contactBody()], meta: { duplicate: true } },
    }));
    await screen.findAllByRole("link", { name: "Acme Lead" });
    fireEvent.click(screen.getByRole("button", { name: "Create lead" }));
    const dialog = within(await screen.findByRole("dialog"));
    fireEvent.change(dialog.getByLabelText("Contact name"), { target: { value: "Owner" } });
    fireEvent.click(dialog.getByRole("button", { name: "Create lead" }));
    await dialog.findByText("Existing lead updated");
    expect(dialog.getByText(/saved as an additional contact/)).toBeInTheDocument();
    expect(navigations).toHaveLength(0);
    fireEvent.click(dialog.getByRole("button", { name: "View existing lead" }));
    await waitFor(() =>
      expect(navigations.at(-1)).toMatchObject({
        to: "/platform/leads/$publicId",
        params: { publicId: leadIds.lead },
      }),
    );
  });
  it("lets users correct conflicting contact details and resubmit", async () => {
    const net = open();
    net.on(operations.create.key, () => ({ status: 409, body: problemBody(409) }));
    await screen.findAllByRole("link", { name: "Acme Lead" });
    fireEvent.click(screen.getByRole("button", { name: "Create lead" }));
    const dialog = within(await screen.findByRole("dialog"));
    fireEvent.change(dialog.getByLabelText("Contact name"), { target: { value: "Owner" } });
    const submit = dialog.getByRole("button", { name: "Create lead" });
    fireEvent.click(submit);
    await dialog.findByText(/match more than one lead/);
    expect(navigations).toHaveLength(0);
    expect(submit).toBeEnabled();
    net.on(operations.create.key, () => ({
      status: 201,
      body: { lead: leadBody(), contacts: [contactBody()], meta: { duplicate: false } },
    }));
    fireEvent.change(dialog.getByLabelText("Contact email"), {
      target: { value: "corrected@example.com" },
    });
    fireEvent.click(submit);
    await waitFor(() =>
      expect(navigations.at(-1)).toMatchObject({ to: "/platform/leads/$publicId" }),
    );
  });
  it("renders empty records without inventing conversion actions", async () => {
    open({ items: [], meta: pageMeta() });
    expect(await screen.findByText("No leads yet")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Convert immediately" })).toBeNull();
  });
  /**
   * @given The leads list read fails with 403, 429 or 500 and a problem body.
   * @when The leads page loads.
   * @then An alert shows without server diagnostic text and Create lead is disabled.
   */
  it.each([403, 429, 500])(
    "bounds a %s list failure without server diagnostics",
    async (status) => {
      open(problemBody(status), status);
      await screen.findByRole("alert");
      expect(document.body.textContent).not.toMatch(/canary/);
      expect(screen.getByRole("button", { name: "Create lead" })).toBeDisabled();
    },
  );
  it("does not retry a malformed response or offer writes", async () => {
    const net = open({ data: [] });
    await screen.findByText("The response could not be verified. This section is unavailable.");
    expect(screen.queryByRole("button", { name: "Retry read" })).toBeNull();
    expect(net.count(operations.leads.key)).toBe(1);
  });
});
