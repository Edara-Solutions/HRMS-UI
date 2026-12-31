import { afterEach, describe, expect, it, vi } from "bun:test";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

import { useCompanySession } from "@/shared/auth";

import { companySessionFixture } from "../../../../test/audience-fixtures";
import { accessPolicyBody } from "../../../../test/company-organization-fixtures";
import { peopleIds, personBody } from "../../../../test/company-people-fixtures";
import { problemBody } from "../../../../test/operation-fakes";
import { operationNetwork } from "../../../../test/operation-request-mock";
import type { PersonRecord } from "../model/person";
import { PersonAddress } from "./person-address";

vi.mock("@/shared/ui/location-select-data", () => ({
  loadCountries: async () => [{ id: 65, name: "Egypt" }],
  loadStates: async () => [],
}));
vi.mock("@tanstack/react-router", async (original) => ({
  ...(await original<typeof import("@tanstack/react-router")>()),
  useBlocker: () => ({ status: "idle" }),
}));

const ADDRESS = "/api/v1/company/users/{userPublicId}/address";
const GET = `GET ${ADDRESS}`;
const PUT = `PUT ${ADDRESS}`;
const home = {
  addressLine: "12 Example Street",
  city: "Cairo",
  postalCode: null,
  country: "Egypt",
};
const read = "employee-addresses:read";
const update = "employee-addresses:update";
const policy = "company-access-policies:read";

afterEach(() => {
  cleanup();
  useCompanySession.getState().clearSession();
});

interface Options {
  permissions?: string[];
  target?: string;
  status?: string;
  mode?: string;
}

function page({
  permissions = [read, update, policy],
  target = peopleIds.colleague,
  status = "ACTIVE",
  mode = "NORMAL",
}: Options = {}) {
  const network = operationNetwork.install();
  network.on(GET, () => ({ status: 200, body: { address: home } }));
  network.on(PUT, (input) => ({
    status: 200,
    body: { address: (input as { body: { address: unknown } }).body.address },
  }));
  network.on("GET /api/v1/company/access-policy", () => ({
    status: 200,
    body: accessPolicyBody(mode),
  }));
  useCompanySession
    .getState()
    .setSession(companySessionFixture({ publicId: peopleIds.actor, permissions }));
  const queries = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const person = personBody(target, { status }) as PersonRecord;
  const view = render(
    <QueryClientProvider client={queries}>
      <PersonAddress person={person} />
    </QueryClientProvider>,
  );
  return { network, queries, person, view };
}

const section = () => screen.getByRole("region", { name: "Home address" });
const edit = async () =>
  fireEvent.click(await screen.findByRole("button", { name: "Edit home address" }));

describe("A person's home address", () => {
  /**
   * @given Someone without the address permissions, or with update alone.
   * @when The employee page is opened.
   * @then There is no section and no request.
   */
  it.each([[[]], [[update]]])("is absent without the right to read %j", async (permissions) => {
    const { network, view } = page({ permissions });

    await act(() => new Promise((resolve) => setTimeout(resolve, 20)));

    expect(view.container).toBeEmptyDOMElement();
    expect(network.count(GET)).toBe(0);
  });

  /**
   * @given The right to read and not to update.
   * @when The page is opened.
   * @then The address shows without Edit.
   */
  it("offers no Edit to a reader", async () => {
    page({ permissions: [read] });

    expect(await screen.findByText(home.addressLine)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Edit/ })).not.toBeInTheDocument();
  });

  /**
   * @given HR changing someone's address.
   * @when It is saved.
   * @then The form says they are told without the address, the browser fills nothing, and it is sent
   *   for that person.
   */
  it("says they will be told and saves for them", async () => {
    const { network, person } = page();
    await edit();

    expect(section()).toHaveTextContent(
      `${person.firstName} will be notified in the portal that the address changed. The notice does not show the address.`,
    );
    const city = screen.getByRole("textbox", { name: "City" });
    expect(city).toHaveAttribute("autocomplete", "off");
    fireEvent.change(city, { target: { value: "Giza" } });
    fireEvent.click(screen.getByRole("button", { name: "Save address" }));

    expect(await screen.findByText("Address saved")).toBeInTheDocument();
    expect(network.calls.find((call) => call.key === PUT)?.input).toEqual({
      params: { userPublicId: peopleIds.colleague },
      body: { address: { ...home, city: "Giza" } },
    });
  });

  /**
   * @given One's own employee page, or that of someone who has left.
   * @when The address is edited.
   * @then No notification is mentioned.
   */
  it.each([
    ["their own page", { target: peopleIds.actor }],
    ["someone who has left", { status: "TERMINATED" }],
  ])("mentions no notification on %s", async (_case, options) => {
    page(options);

    await edit();

    expect(section()).not.toHaveTextContent("notified");
  });

  /**
   * @given Someone the portal sends no notices to yet or for now.
   * @when Their address is edited.
   * @then No notification is promised.
   */
  it.each(["ONBOARDING", "SUSPENDED"])("promises no notification to %s", async (status) => {
    page({ status });

    await edit();

    expect(section()).not.toHaveTextContent("notified");
  });

  /**
   * @given Someone on probation.
   * @when Their address is edited.
   * @then The notification is mentioned.
   */
  it("mentions the notification for someone on probation", async () => {
    page({ status: "PROBATION" });

    await edit();

    expect(section()).toHaveTextContent("notified");
  });

  /**
   * @given The right to update taken away while the form is open.
   * @when The save is refused.
   * @then The form goes and the refusal is still said.
   */
  it("says why the form went when updating is no longer allowed", async () => {
    const { network } = page();
    network.on(PUT, () => {
      useCompanySession
        .getState()
        .setSession(
          companySessionFixture({ publicId: peopleIds.actor, permissions: [read, policy] }),
        );
      return { status: 403, body: problemBody(403) };
    });
    await edit();
    fireEvent.change(screen.getByRole("textbox", { name: "City" }), { target: { value: "Giza" } });

    fireEvent.click(screen.getByRole("button", { name: "Save address" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("no longer make this change");
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
  });

  /**
   * @given A save refused because the workspace turned read-only.
   * @when Changes are allowed again while another field is being typed in.
   * @then Focus stays in that field.
   */
  it("leaves focus alone when changes are allowed again", async () => {
    const { network, queries } = page();
    let mode = "NORMAL";
    network.on("GET /api/v1/company/access-policy", () => ({
      status: 200,
      body: accessPolicyBody(mode),
    }));
    network.on(PUT, () => {
      mode = "READ_ONLY";
      return {
        status: 403,
        body: problemBody(403, { code: "COMPANY_ACCESS_DENIED", mode }),
      };
    });
    await edit();
    const city = screen.getByRole("textbox", { name: "City" });
    fireEvent.change(city, { target: { value: "Giza" } });
    fireEvent.click(screen.getByRole("button", { name: "Save address" }));
    await screen.findByRole("alert");
    const save = screen.getByRole("button", { name: "Save address" });
    await waitFor(() => expect(save).toBeDisabled());
    act(() => city.focus());

    mode = "NORMAL";
    await act(() => queries.invalidateQueries());

    await waitFor(() => expect(save).toBeEnabled());
    expect(city).toHaveFocus();
  });

  /**
   * @given A read-only workspace.
   * @when The page is opened.
   * @then The address is read and cannot be edited.
   */
  it("cannot be edited while the workspace is read-only", async () => {
    page({ mode: "READ_ONLY" });

    await screen.findByText(home.addressLine);

    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Edit home address" })).toBeDisabled(),
    );
  });

  /**
   * @given An address on screen.
   * @when The right to read it is taken away.
   * @then The section goes and the address is not kept.
   */
  it("forgets the address once the right to read it is lost", async () => {
    const { queries, view } = page();
    await screen.findByText(home.addressLine);

    act(() =>
      useCompanySession
        .getState()
        .setSession(companySessionFixture({ publicId: peopleIds.actor, permissions: [policy] })),
    );

    await waitFor(() => expect(view.container).toBeEmptyDOMElement());
    await waitFor(() =>
      expect(
        JSON.stringify(
          queries
            .getQueryCache()
            .getAll()
            .map((query) => query.state.data),
        ),
      ).not.toContain("Example Street"),
    );
  });
});
