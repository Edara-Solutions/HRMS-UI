import { afterEach, beforeEach, describe, expect, it, vi } from "bun:test";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

import { useCompanySession } from "@/shared/auth";
import { usePreferencesStore } from "@/shared/config";
import { i18next } from "@/shared/i18n";

import { companySessionFixture } from "../../../test/audience-fixtures";
import { problemBody } from "../../../test/operation-fakes";
import { operationNetwork } from "../../../test/operation-request-mock";
import { loadSelfService } from "../api/self-service";
import { OwnHomeAddress } from "./own-home-address";

vi.mock("@/shared/ui/location-select-data", () => ({
  loadCountries: async () => [
    { id: 65, name: "Egypt" },
    { id: 194, name: "Saudi Arabia" },
  ],
  loadStates: async () => [],
}));

const ADDRESS = "/api/v1/company/me/address";
const GET = `GET ${ADDRESS}`;
const PUT = `PUT ${ADDRESS}`;
const DELETE = `DELETE ${ADDRESS}`;
const home = {
  addressLine: "12 Example Street, Building 3",
  city: "Cairo",
  postalCode: "11511",
  country: "Egypt",
};
const publicId = "e4827627-311b-4fe2-a73d-387967af596f";
const ownKey = ["company", publicId, "self-address"];

afterEach(async () => {
  cleanup();
  useCompanySession.getState().clearSession();
  usePreferencesStore.setState({ locale: "en" });
  await i18next.changeLanguage("en");
});

beforeEach(() => {
  useCompanySession.getState().setSession(companySessionFixture());
});

async function page(address: typeof home | null = home) {
  const network = operationNetwork.install();
  let held: unknown = address;
  network.on(GET, () => ({ status: 200, body: { address: held } }));
  network.on(PUT, (input) => {
    held = (input as { body: { address: unknown } }).body.address;
    return { status: 200, body: { address: held } };
  });
  network.on(DELETE, () => {
    held = null;
    return { status: 204 };
  });
  const service = await loadSelfService("company");
  const queries = new QueryClient();
  const root = createRootRoute();
  const route = (path: string, component: () => React.ReactNode) =>
    createRoute({ getParentRoute: () => root, path, component });
  const router = createRouter({
    routeTree: root.addChildren([
      route("/", () => (
        <OwnHomeAddress identity={{ audience: "company", publicId }} service={service} />
      )),
      route("/away", () => <p>Away</p>),
    ]),
    history: createMemoryHistory({ initialEntries: ["/"] }),
  });
  render(
    <QueryClientProvider client={queries}>
      {/* This test's routes are not the app's registered ones, which the prop is typed to. */}
      <RouterProvider router={router as never} />
    </QueryClientProvider>,
  );
  await screen.findByRole("region", { name: "Home address" });
  return { network, router, queries };
}

const section = () => screen.getByRole("region", { name: "Home address" });
const button = (name: string) => screen.getByRole("button", { name });
const box = (name: string | RegExp) => screen.getByRole("textbox", { name });
const type = (name: string | RegExp, value: string) =>
  fireEvent.change(box(name), { target: { value } });
const sent = (network: typeof operationNetwork.current) =>
  network.calls.filter((call) => call.key === PUT).map((call) => call.input);
async function edit() {
  fireEvent.click(await screen.findByRole("button", { name: "Edit home address" }));
}
const save = () => fireEvent.click(button("Save address"));
const held = (queries: QueryClient) =>
  JSON.stringify([
    queries
      .getQueryCache()
      .getAll()
      .map((query) => query.state.data),
    queries
      .getMutationCache()
      .getAll()
      .map((mutation) => mutation.state.variables),
  ]);

describe("One's own home address", () => {
  /**
   * @given An employee with an address.
   * @when Their profile is opened.
   * @then It is read with who may see it, and Edit beside it.
   */
  it("shows the address and who can see it", async () => {
    await page();

    expect(await screen.findByText(home.addressLine)).toBeInTheDocument();
    expect(section()).toHaveTextContent("Cairo 11511, Egypt");
    expect(section()).toHaveTextContent("Being your manager is not enough.");
    expect(button("Edit home address")).toBeInTheDocument();
  });

  /**
   * @given An employee with no address.
   * @when "Add your home address" is pressed.
   * @then The form opens in its place with focus on the address line.
   */
  it("starts an address from the empty lines", async () => {
    await page(null);

    fireEvent.click(await screen.findByRole("button", { name: "Add your home address" }));

    expect(box("Address")).toHaveFocus();
    expect(screen.queryByRole("button", { name: "Remove address" })).not.toBeInTheDocument();
  });

  /**
   * @given An address being changed.
   * @when It is saved.
   * @then The whole address is sent trimmed, shown, and focus returns to Edit.
   */
  it("saves the whole address and returns to reading it", async () => {
    const { network } = await page();
    await edit();

    type("Address", "  7 Nile Road  ");
    type(/Postal code/, "");
    save();

    expect(await screen.findByText("Address saved")).toBeInTheDocument();
    expect(sent(network)).toEqual([
      { body: { address: { ...home, addressLine: "7 Nile Road", postalCode: null } } },
    ]);
    expect(section()).toHaveTextContent("7 Nile Road");
    await waitFor(() => expect(button("Edit home address")).toHaveFocus());
  });

  /**
   * @given A form with required fields empty.
   * @when It is saved.
   * @then Each says what to enter, the first takes focus, and nothing is sent.
   */
  it("asks for what is missing", async () => {
    const { network } = await page(null);
    fireEvent.click(await screen.findByRole("button", { name: "Add your home address" }));

    save();

    expect(section()).toHaveTextContent("Enter the building, street and area.");
    expect(section()).toHaveTextContent("Enter the city.");
    expect(section()).toHaveTextContent("Choose the country.");
    expect(box("Address")).toHaveFocus();
    expect(box("City")).toHaveAttribute("aria-invalid", "true");
    expect(network.count(PUT)).toBe(0);
  });

  /**
   * @given A save the server refuses for the city.
   * @when It has answered.
   * @then It is said at the city and what was typed stays.
   */
  it("shows a field the server refused at that field", async () => {
    const { network } = await page();
    network.on(PUT, () => ({
      status: 422,
      body: problemBody(422, { invalidParams: ["/address/city"] }),
    }));
    await edit();
    type("City", "Giza");

    save();

    await waitFor(() => expect(box("City")).toHaveAttribute("aria-invalid", "true"));
    expect(box("City")).toHaveAccessibleDescription("This was not accepted.");
    expect(box("City")).toHaveValue("Giza");
  });

  /**
   * @given A save the server cannot confirm.
   * @when It has failed.
   * @then It says so, keeps what was typed and reads the address again.
   */
  it("keeps what was typed when a save is not confirmed", async () => {
    const { network } = await page();
    network.on(PUT, () => ({ status: 500, body: problemBody(500) }));
    await edit();
    type("City", "Giza");

    save();

    expect(await screen.findByRole("alert")).toHaveTextContent("could not confirm");
    expect(box("City")).toHaveValue("Giza");
    await waitFor(() => expect(network.count(GET)).toBe(2));
  });

  /**
   * @given A save that is still running.
   * @when The page is left and the save then succeeds.
   * @then The address is not put back into memory.
   */
  it("keeps nothing of a save that finishes after the page is left", async () => {
    const { network, router, queries } = await page();
    let finish = () => {};
    network.on(
      PUT,
      () =>
        new Promise((resolve) => {
          finish = () => resolve({ status: 200, body: { address: { ...home, city: "Giza" } } });
        }),
    );
    await edit();
    type("City", "Giza");
    save();
    await waitFor(() => expect(network.count(PUT)).toBe(1));
    void router.navigate({ to: "/away" as never });
    fireEvent.click(await screen.findByRole("button", { name: "Leave" }));
    await screen.findByText("Away");
    await waitFor(() => expect(queries.getQueryState(ownKey)).toBeUndefined());

    await act(async () => {
      finish();
      await new Promise((resolve) => setTimeout(resolve, 20));
    });

    expect(held(queries)).not.toContain("Example Street");
  });

  /**
   * @given An address on screen.
   * @when Reading it again is refused.
   * @then It is hidden at once and the session is read again.
   */
  it("hides the address as soon as reading it is refused", async () => {
    const { network, queries } = await page();
    await screen.findByText(home.addressLine);
    network.on(GET, () => ({ status: 403, body: problemBody(403) }));

    await act(() => queries.invalidateQueries());

    await waitFor(() => expect(screen.queryByText(home.addressLine)).not.toBeInTheDocument());
    await waitFor(() => expect(network.count("GET /api/v1/company/me")).toBeGreaterThan(0));
  });

  /**
   * @given A save the server refuses for the city.
   * @when It has answered.
   * @then Focus is at the city.
   */
  it("moves focus to the first field the server refused", async () => {
    const { network } = await page();
    network.on(PUT, () => ({
      status: 422,
      body: problemBody(422, { invalidParams: ["/address/city"] }),
    }));
    await edit();
    type("City", "Giza");

    save();

    await waitFor(() => expect(box("City")).toHaveFocus());
  });

  /**
   * @given A save or a removal the server cannot confirm.
   * @when It has failed.
   * @then Focus is back on the button that sent it.
   */
  it("keeps focus on the action after a failure", async () => {
    const { network } = await page();
    network.on(PUT, () => ({ status: 500, body: problemBody(500) }));
    network.on(DELETE, () => ({ status: 500, body: problemBody(500) }));
    await edit();
    type("City", "Giza");
    save();
    await waitFor(() => expect(button("Save address")).toHaveFocus());

    fireEvent.click(button("Remove address"));
    fireEvent.click(button("Remove address"));

    await screen.findByRole("alert");
    await waitFor(() => expect(button("Remove address")).toHaveFocus());
  });

  /**
   * @given The form as it opened.
   * @when It is saved unchanged.
   * @then Nothing is sent and nothing is claimed.
   */
  it("sends nothing for the same address", async () => {
    const { network } = await page();
    await edit();

    save();

    await waitFor(() => expect(button("Edit home address")).toHaveFocus());
    expect(network.count(PUT)).toBe(0);
    expect(section()).not.toHaveTextContent("Address saved");
  });

  /**
   * @given An address being edited.
   * @when It is removed, after once keeping it.
   * @then It is asked about in place, removed once, and the empty lines take focus.
   */
  it("removes the address after asking once", async () => {
    const { network } = await page();
    await edit();

    fireEvent.click(button("Remove address"));
    expect(button("Keep it")).toHaveFocus();
    fireEvent.click(button("Keep it"));
    await waitFor(() => expect(button("Remove address")).toHaveFocus());
    fireEvent.click(button("Remove address"));
    expect(screen.getByRole("group", { name: "Remove this address?" })).toBeInTheDocument();
    fireEvent.click(button("Remove address"));

    expect(await screen.findByText("Address removed")).toBeInTheDocument();
    expect(network.count(DELETE)).toBe(1);
    await waitFor(() => expect(button("Add your home address")).toHaveFocus());
  });

  /**
   * @given An address that could not be read.
   * @when "Try again" is pressed.
   * @then It is read and shown.
   */
  it("offers to read it again after a failure", async () => {
    const network = operationNetwork.install();
    network.on(GET, () => {
      throw new Error("offline");
    });
    const service = await loadSelfService("company");
    render(
      <QueryClientProvider client={new QueryClient()}>
        <OwnHomeAddress identity={{ audience: "company", publicId }} service={service} />
      </QueryClientProvider>,
    );
    const retry = await screen.findByRole("button", { name: "Try again" });
    network.on(GET, () => ({ status: 200, body: { address: home } }));

    fireEvent.click(retry);

    expect(await screen.findByText(home.addressLine)).toBeInTheDocument();
  });

  /**
   * @given A workspace that has turned read-only.
   * @when A save is refused for it.
   * @then It says changes are paused and keeps what was typed.
   */
  it("says when changes are paused", async () => {
    const { network } = await page();
    network.on(PUT, () => ({
      status: 403,
      body: problemBody(403, { code: "COMPANY_ACCESS_DENIED", mode: "READ_ONLY" }),
    }));
    await edit();
    type("City", "Giza");

    save();

    expect(await screen.findByRole("alert")).toHaveTextContent("Changes are paused");
    expect(box("City")).toHaveValue("Giza");
  });

  /**
   * @given One's own form.
   * @when It is open.
   * @then The browser may fill it.
   */
  it("lets the browser fill one's own address", async () => {
    await page();

    await edit();

    expect(box("Address")).toHaveAttribute("autocomplete", "street-address");
    expect(box("City")).toHaveAttribute("autocomplete", "address-level2");
    expect(box(/Postal code/)).toHaveAttribute("autocomplete", "postal-code");
    expect(box("Address")).toHaveAttribute("maxlength", "255");
    expect(box("City")).toHaveAttribute("maxlength", "120");
    expect(box(/Postal code/)).toHaveAttribute("maxlength", "20");
  });

  /**
   * @given A typed change.
   * @when The page is left.
   * @then It asks first, and leaving discards it.
   */
  it("asks before leaving with typed changes", async () => {
    const { router } = await page();
    await edit();
    type("City", "Giza");

    void router.navigate({ to: "/away" as never });

    expect(
      await screen.findByRole("dialog", { name: "Leave without saving?" }),
    ).toBeInTheDocument();
    fireEvent.click(button("Leave"));
    expect(await screen.findByText("Away")).toBeInTheDocument();
  });

  /**
   * @given An address that has been read and changed.
   * @when The page is left.
   * @then Nothing of it stays in memory.
   */
  it("forgets the address with the page", async () => {
    const { router, queries } = await page();
    await edit();
    type("City", "Giza");
    save();
    await screen.findByText("Address saved");

    await router.navigate({ to: "/away" as never });

    await screen.findByText("Away");
    await waitFor(() => expect(held(queries)).not.toContain("Example Street"));
    expect(router.state.location.href).toBe("/away");
    expect(JSON.stringify({ ...localStorage, ...sessionStorage })).not.toContain("Example Street");
  });

  /**
   * @given The Arabic portal.
   * @when The profile is opened.
   * @then The section and its actions are in Arabic.
   */
  it("speaks Arabic", async () => {
    usePreferencesStore.setState({ locale: "ar" });
    await i18next.changeLanguage("ar");
    const network = operationNetwork.install();
    network.on(GET, () => ({ status: 200, body: { address: home } }));
    const service = await loadSelfService("company");
    render(
      <QueryClientProvider client={new QueryClient()}>
        <OwnHomeAddress identity={{ audience: "company", publicId }} service={service} />
      </QueryClientProvider>,
    );

    expect(await screen.findByRole("region", { name: "عنوان المنزل" })).toBeInTheDocument();
    expect(await screen.findByRole("button", { name: "تعديل عنوان المنزل" })).toBeInTheDocument();
  });
});
