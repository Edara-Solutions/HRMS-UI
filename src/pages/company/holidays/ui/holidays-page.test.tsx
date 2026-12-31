import { afterEach, beforeEach, describe, expect, it, setSystemTime } from "bun:test";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

import { useCompanySession } from "@/shared/auth";
import { usePreferencesStore } from "@/shared/config";
import { i18next } from "@/shared/i18n";

import { companySessionFixture } from "../../../../test/audience-fixtures";
import { accessPolicyBody } from "../../../../test/company-organization-fixtures";
import { problemBody } from "../../../../test/operation-fakes";
import { operationNetwork } from "../../../../test/operation-request-mock";
import type { Holiday } from "../api/holidays";
import { HolidaysPage } from "./holidays-page";

// The router restores scroll on navigation, which jsdom cannot do.
window.scrollTo = () => {};

const eid: Holiday = {
  publicId: "a0d67fb0-9562-4d94-a6d4-dce8e3ac17b6",
  name: "Eid al-Adha",
  nameLanguage: "en",
  secondName: "عيد الأضحى",
  startsOn: "2027-05-16",
  endsOn: "2027-05-19",
  wholeCompany: true,
  branches: [],
  cancelled: false,
  canChange: true,
  canCancel: true,
};
const running: Holiday = {
  ...eid,
  publicId: "b0d67fb0-9562-4d94-a6d4-dce8e3ac17b6",
  name: "Spring break",
  secondName: null,
  startsOn: "2027-04-19",
  endsOn: "2027-04-21",
  canCancel: false,
};

const all = [
  "company-access-policies:read",
  "company-holidays:read",
  "company-holidays:create",
  "company-holidays:update",
  "company-holidays:delete",
  "company-branches:read",
];

function renderHolidays({ items = [eid, running], permissions = all } = {}) {
  operationNetwork.install();
  const network = operationNetwork.current;
  const stored = { items };
  network.on("GET /api/v1/company/holidays", () => ({ status: 200, body: stored }));
  network.on("GET /api/v1/company/branches", () => ({ status: 200, body: { items: [] } }));
  network.on("GET /api/v1/company/access-policy", () => ({
    status: 200,
    body: accessPolicyBody("NORMAL"),
  }));
  const notified = () => ({ status: 200, body: { notified: 248 } });
  network.on("POST /api/v1/company/holidays/preview", notified);
  network.on("POST /api/v1/company/holidays/{holidayPublicId}/preview", notified);
  network.on("POST /api/v1/company/holidays/{holidayPublicId}/cancel/preview", notified);
  useCompanySession.getState().setSession(companySessionFixture({ permissions }));

  const root = createRootRoute();
  const router = createRouter({
    routeTree: root.addChildren([
      createRoute({
        getParentRoute: () => root,
        path: "/company/holidays",
        component: () => <HolidaysPage onYearChange={() => {}} />,
      }),
    ]),
    history: createMemoryHistory({ initialEntries: ["/company/holidays"] }),
  });
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return { network, stored };
}

const day = (date: string) => document.querySelector<HTMLElement>(`[data-date="${date}"]`)!;
const loaded = () => screen.findByRole("heading", { name: "May" });
const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const press = async (name: string) =>
  act(async () => {
    fireEvent.click(screen.getByRole("button", { name }));
  });

/** A mouse drag from one day to another, without letting go. */
function drag(from: string, to: string) {
  // jsdom has no PointerEvent, so the press is sent as the mouse event it extends.
  fireEvent(day(from), new MouseEvent("pointerdown", { bubbles: true, button: 0 }));
  document.elementFromPoint = () => day(to);
  fireEvent.pointerMove(document);
}

/** The form's own button, which shares its words with the one above the calendar. */
const submit = async (name: string) =>
  act(async () => {
    fireEvent.click(within(screen.getByRole("form")).getByRole("button", { name }));
  });

const sent = (network: typeof operationNetwork.current, key: string) =>
  network.calls.filter((call) => call.key === key);

beforeEach(async () => {
  setSystemTime(new Date("2027-04-20T09:00:00Z"));
  usePreferencesStore.setState({ locale: "en" });
  await i18next.changeLanguage("en");
});
afterEach(() => {
  cleanup();
  setSystemTime();
});

describe("Holidays page", () => {
  /**
   * @given A year with a running and a coming Holiday.
   * @when The page opens.
   * @then Each day names its Holiday and the coming ones are listed soonest first.
   */
  it("shows the year and what is coming", async () => {
    renderHolidays();
    await loaded();

    expect(day("2027-05-17").getAttribute("aria-label")).toBe(
      "Monday, 17 May 2027: Eid al-Adha, Whole Company",
    );
    expect(day("2027-05-17").dataset.band).toBe("all");
    const next = within(screen.getByRole("region", { name: "Coming up" }));
    expect(next.getAllByRole("button").map((button) => button.textContent)).toEqual([
      "19 AprSpring break3 days",
      "16 MayEid al-Adha4 days",
    ]);
  });

  /**
   * @given The page with nothing opened.
   * @when Days are dragged across, a name is typed and it is saved.
   * @then The whole Company gets those days and the page says it was saved.
   */
  it("adds a Holiday dragged across days", async () => {
    const { network } = renderHolidays();
    network.on("POST /api/v1/company/holidays", () => ({ status: 201, body: eid }));
    await loaded();

    drag("2027-09-09", "2027-09-06");
    fireEvent.pointerUp(document);
    type("Name", "Retreat");

    expect(screen.getByTestId("holiday-span").textContent).toBe("Mon 6 Sept – Thu 9 Sept, 4 days.");
    await screen.findByText("248 people");
    await submit("Add holiday");
    await screen.findByRole("status");

    expect(sent(network, "POST /api/v1/company/holidays").map((call) => call.input)).toEqual([
      {
        body: {
          name: "Retreat",
          secondName: null,
          startsOn: "2027-09-06",
          endsOn: "2027-09-09",
          wholeCompany: true,
        },
      },
    ]);
    expect(screen.getByRole("status").textContent).toBe("Saved");
  });

  /**
   * @given A coming Holiday.
   * @when Its band is dragged a week on and Escape is pressed before letting go.
   * @then It is where it was and nothing is left to save.
   */
  it("gives a drag up on Escape", async () => {
    renderHolidays();
    await loaded();

    drag("2027-05-17", "2027-05-24");
    expect(day("2027-05-24").dataset.band).toBe("all");
    expect(day("2027-05-16").dataset.left).toBe("true");
    fireEvent.keyDown(document.body, { key: "Escape" });

    expect(day("2027-05-24").dataset.band).toBeUndefined();
    expect(day("2027-05-16").dataset.band).toBe("all");
    expect(screen.queryByLabelText("Name")).toBeNull();
  });

  /**
   * @given A coming Holiday dragged to new days.
   * @when The move is saved.
   * @then The old days are named before saving and the whole Holiday is sent.
   */
  it("moves a Holiday by dragging it", async () => {
    const { network } = renderHolidays();
    network.on("PUT /api/v1/company/holidays/{holidayPublicId}", () => ({
      status: 200,
      body: eid,
    }));
    await loaded();

    drag("2027-05-16", "2027-05-23");
    fireEvent.pointerUp(document);

    expect(screen.getByTestId("holiday-span").textContent).toBe(
      "Sun 23 May – Wed 26 May, 4 days. Was 16 May – 19 May.",
    );
    await press("Save new dates");
    await screen.findByRole("status");

    expect(
      sent(network, "PUT /api/v1/company/holidays/{holidayPublicId}").map((call) => call.input),
    ).toEqual([
      {
        params: { holidayPublicId: eid.publicId },
        body: {
          name: "Eid al-Adha",
          secondName: "عيد الأضحى",
          startsOn: "2027-05-23",
          endsOn: "2027-05-26",
          wholeCompany: true,
        },
      },
    ]);
  });

  /**
   * @given A form opened with the keyboard on a free day.
   * @when It is saved without a name, and then the server refuses it.
   * @then The problem is named by the field, and after the refusal the typing is kept.
   */
  it("explains a refusal and keeps what was typed", async () => {
    const { network } = renderHolidays();
    network.on("POST /api/v1/company/holidays", () => ({
      status: 422,
      body: problemBody(422, { code: "HOLIDAY_STARTS_IN_PAST" }),
    }));
    await loaded();

    fireEvent.click(day("2027-06-01"));
    await submit("Add holiday");
    expect(screen.getAllByRole("alert").map((alert) => alert.textContent)).toContain(
      "Enter a name.",
    );
    expect(sent(network, "POST /api/v1/company/holidays")).toHaveLength(0);

    type("Name", "Retreat");
    await submit("Add holiday");

    await screen.findByText("The first day cannot be before today.");
    expect(screen.getByLabelText<HTMLInputElement>("Name").value).toBe("Retreat");
  });

  /**
   * @given A Holiday open in the form that someone else then moves.
   * @when It is saved.
   * @then Nothing is sent and the change is pointed out, and saving again goes through.
   */
  it("points out another person's change before saving over it", async () => {
    const { network, stored } = renderHolidays();
    network.on("PUT /api/v1/company/holidays/{holidayPublicId}", () => ({
      status: 200,
      body: eid,
    }));
    await loaded();

    fireEvent.click(day("2027-05-17"));
    type("Name", "Eid");
    stored.items = [{ ...eid, endsOn: "2027-05-20" }, running];
    await press("Save changes");

    await screen.findByText(/Someone else changed this holiday/);
    expect(sent(network, "PUT /api/v1/company/holidays/{holidayPublicId}")).toHaveLength(0);
    // The form still holds the days it was opened with, so saving now moves the holiday back.
    await press("Save new dates");
    await waitFor(() =>
      expect(sent(network, "PUT /api/v1/company/holidays/{holidayPublicId}")).toHaveLength(1),
    );
  });

  /**
   * @given A coming Holiday open in the form.
   * @when It is cancelled and the question is answered.
   * @then The number told is shown before, and one cancel is sent.
   */
  it("cancels a Holiday after asking", async () => {
    const { network } = renderHolidays();
    network.on("POST /api/v1/company/holidays/{holidayPublicId}/cancel", () => ({
      status: 200,
      body: { ...eid, cancelled: true, canChange: false, canCancel: false },
    }));
    await loaded();

    fireEvent.click(day("2027-05-17"));
    await press("Cancel this holiday");
    const dialog = within(screen.getByRole("dialog", { name: "Cancel Eid al-Adha?" }));
    await dialog.findByText("248 people");
    await act(async () => {
      fireEvent.click(dialog.getByRole("button", { name: "Cancel this holiday" }));
    });

    await screen.findByText("Holiday cancelled");
    expect(sent(network, "POST /api/v1/company/holidays/{holidayPublicId}/cancel")).toHaveLength(1);
  });

  /**
   * @given A Holiday that has started.
   * @when It is opened and dragged.
   * @then Only its last day is offered, it cannot be cancelled, and it does not move.
   */
  it("allows only the last day of a running Holiday", async () => {
    renderHolidays();
    await loaded();

    drag("2027-04-20", "2027-04-27");
    fireEvent.pointerUp(document);

    expect(screen.getByLabelText<HTMLInputElement>("Name").disabled).toBe(true);
    expect(screen.getByText(/only its last day can change/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Cancel this holiday" })).toBeNull();
    expect(screen.queryByRole("button", { name: "One day later" })).toBeNull();
    expect(day("2027-04-27").dataset.band).toBeUndefined();
  });

  /**
   * @given Someone who may only view Holidays.
   * @when They press free days and open a Holiday.
   * @then Nothing can be added, moved, saved or cancelled.
   */
  it("offers a viewer nothing to change", async () => {
    renderHolidays({ permissions: ["company-access-policies:read", "company-holidays:read"] });
    await loaded();

    fireEvent.click(day("2027-06-01"));
    expect(screen.queryByLabelText("Name")).toBeNull();
    expect(screen.queryByRole("button", { name: "Add holiday" })).toBeNull();
    drag("2027-05-17", "2027-05-24");
    fireEvent.pointerUp(document);

    expect(day("2027-05-24").dataset.band).toBeUndefined();
    expect(screen.getByText("You can view holidays but not change them.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Save|Cancel this/ })).toBeNull();
  });

  /**
   * @given A name typed for a new Holiday.
   * @when Another Holiday is opened, and the question is declined.
   * @then The typing is still there.
   */
  it("asks before unsaved typing is dropped", async () => {
    renderHolidays();
    await loaded();

    fireEvent.click(day("2027-06-01"));
    type("Name", "Retreat");
    fireEvent.click(day("2027-05-17"));
    expect(screen.getByRole("dialog", { name: "Discard your changes?" })).toBeTruthy();
    await press("Keep editing");

    expect(screen.getByLabelText<HTMLInputElement>("Name").value).toBe("Retreat");
  });
});
