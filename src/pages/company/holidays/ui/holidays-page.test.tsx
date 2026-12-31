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
      createRoute({ getParentRoute: () => root, path: "/elsewhere", component: () => null }),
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
  return { network, stored, router };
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
    await screen.findByText("Saved");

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
    await screen.findByText("Saved");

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

  /**
   * @given A running Holiday, and a server that refuses a preview renaming it.
   * @when Its last day is brought forward.
   * @then The number told is shown.
   */
  it("previews a running Holiday under its stored names", async () => {
    const { network } = renderHolidays();
    network.on("POST /api/v1/company/holidays/{holidayPublicId}/preview", (input) =>
      JSON.stringify(input).includes('"name":"Spring break"')
        ? { status: 200, body: { notified: 7 } }
        : { status: 409, body: problemBody(409, { code: "HOLIDAY_STARTED" }) },
    );
    await loaded();

    fireEvent.click(day("2027-04-20"));
    await act(async () => {
      fireEvent.click(document.getElementById("holiday-endsOn")!);
    });
    await act(async () => {
      fireEvent.click(within(screen.getByRole("grid")).getByText("20"));
    });
    await press("Apply date");

    expect(await screen.findByText("7 people")).toBeTruthy();
  });

  /**
   * @given A Holiday open in the form that someone else then cancels.
   * @when It is saved, and the page is then left.
   * @then Nothing is sent, the form says why, and leaving still asks.
   */
  it("says why nothing was saved when the Holiday is gone", async () => {
    const { network, stored, router } = renderHolidays();
    await loaded();

    fireEvent.click(day("2027-05-17"));
    type("Name", "Eid");
    stored.items = [running];
    await press("Save changes");

    await screen.findByText(/Someone else cancelled this holiday/);
    expect(sent(network, "PUT /api/v1/company/holidays/{holidayPublicId}")).toHaveLength(0);
    await act(async () => {
      router.history.push("/elsewhere");
    });
    expect(screen.getByRole("dialog", { name: "Leave without saving?" })).toBeTruthy();
  });

  /**
   * @given Two Holidays on one day, the second under the first.
   * @when The day is tapped and the second is chosen.
   * @then The day is marked, both are offered and the second opens.
   */
  it("offers every Holiday of a day", async () => {
    const under: Holiday = {
      ...eid,
      publicId: "e0d67fb0-9562-4d94-a6d4-dce8e3ac17b6",
      name: "Alexandria day",
      secondName: null,
      startsOn: "2027-05-17",
      endsOn: "2027-05-17",
      wholeCompany: false,
    };
    renderHolidays({ items: [eid, under] });
    await loaded();

    expect(day("2027-05-17").dataset.many).toBe("true");
    expect(day("2027-05-18").dataset.many).toBeUndefined();
    fireEvent.click(day("2027-05-17"));
    const offered = within(screen.getByRole("region", { name: "On Monday, 17 May 2027" }));
    expect(offered.getByRole("button", { name: /Eid al-Adha/ })).toBeTruthy();
    fireEvent.click(offered.getByRole("button", { name: /Alexandria day/ }));

    expect(screen.getByLabelText<HTMLInputElement>("Name").value).toBe("Alexandria day");
  });

  /**
   * @given A server that refuses the Branches, and then the name.
   * @when A Holiday is saved twice.
   * @then Each refusal is explained by what was refused.
   */
  it.each([
    ["/branchPublicIds", "A chosen Branch is no longer active. Choose again."],
    ["/name", "This name was not accepted."],
  ])("explains a refusal of %s", async (field, message) => {
    const { network } = renderHolidays();
    network.on("POST /api/v1/company/holidays", () => ({
      status: 422,
      body: problemBody(422, { invalidParams: [field] }),
    }));
    await loaded();

    fireEvent.click(day("2027-06-01"));
    type("Name", "Retreat");
    await submit("Add holiday");

    expect(await screen.findByText(message)).toBeTruthy();
  });

  /**
   * @given Holidays that cannot be loaded.
   * @when The page opens.
   * @then The failure is told with no empty year and no claim that nothing is coming.
   */
  it("shows no empty year when loading fails", async () => {
    const { network } = renderHolidays();
    network.on("GET /api/v1/company/holidays", () => {
      throw new Error("offline");
    });

    await screen.findByText("Holidays could not be loaded.");
    expect(day("2027-05-17")).toBeNull();
    expect(screen.queryByText("Coming up")).toBeNull();
    expect(screen.queryByRole("button", { name: "Add holiday" })).toBeNull();
  });

  /**
   * @given A coming Holiday whose last day has been cleared.
   * @when The form is shown.
   * @then Moving it by a day is not offered.
   */
  it("offers no move by a day without both days", async () => {
    renderHolidays();
    await loaded();

    fireEvent.click(day("2027-05-17"));
    await act(async () => {
      fireEvent.click(document.getElementById("holiday-endsOn")!);
    });
    await press("Clear");
    await press("Apply date");

    expect(screen.queryByRole("button", { name: "One day later" })).toBeNull();
  });

  /**
   * @given A drag whose release never arrived.
   * @when The mouse moves with no button held.
   * @then The drag is over and the Holiday stays where it was last put.
   */
  it("stops dragging once no button is held", async () => {
    renderHolidays();
    await loaded();

    drag("2027-05-16", "2027-05-23");
    document.elementFromPoint = () => day("2027-06-06");
    fireEvent(document, new MouseEvent("pointermove", { bubbles: true, buttons: 0 }));
    document.elementFromPoint = () => day("2027-06-13");
    fireEvent.pointerMove(document);

    expect(day("2027-05-23").dataset.band).toBe("all");
    expect(day("2027-06-13").dataset.band).toBeUndefined();
  });

  /**
   * @given A save still on its way.
   * @when Another Holiday is opened and the save then succeeds.
   * @then The later form stays open.
   */
  it("leaves a form opened since a slow save", async () => {
    const { network } = renderHolidays();
    const reply = Promise.withResolvers<{ status: number; body: Holiday }>();
    network.on("PUT /api/v1/company/holidays/{holidayPublicId}", () => reply.promise);
    await loaded();

    fireEvent.click(day("2027-05-17"));
    type("Name", "Eid");
    await press("Save changes");
    fireEvent.click(day("2027-04-20"));
    await press("Discard");
    await act(async () => {
      reply.resolve({ status: 200, body: eid });
    });

    await screen.findByText("Saved");
    expect(screen.getByLabelText<HTMLInputElement>("Name").value).toBe("Spring break");
  });

  /**
   * @given Someone who may cancel Holidays but not change them.
   * @when A coming Holiday is opened.
   * @then Cancelling is offered and the page does not call it view only.
   */
  it("does not call it view only for someone who may cancel", async () => {
    renderHolidays({
      permissions: [
        "company-access-policies:read",
        "company-holidays:read",
        "company-holidays:delete",
      ],
    });
    await loaded();

    fireEvent.click(day("2027-05-17"));

    expect(screen.getByRole("button", { name: "Cancel this holiday" })).toBeTruthy();
    expect(screen.queryByText("You can view holidays but not change them.")).toBeNull();
  });

  /**
   * @given A form opened again by Escape after a drag of another Holiday.
   * @when It is changed and saved.
   * @then The form closes, as the save was its own.
   */
  it("closes a form that Escape brought back once it is saved", async () => {
    const july: Holiday = {
      ...eid,
      publicId: "f0d67fb0-9562-4d94-a6d4-dce8e3ac17b6",
      name: "July day",
      secondName: null,
      startsOn: "2027-07-01",
      endsOn: "2027-07-01",
    };
    const { network } = renderHolidays({ items: [eid, july] });
    network.on("PUT /api/v1/company/holidays/{holidayPublicId}", () => ({
      status: 200,
      body: eid,
    }));
    await loaded();

    fireEvent.click(day("2027-05-17"));
    drag("2027-07-01", "2027-07-08");
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(screen.getByLabelText<HTMLInputElement>("Name").value).toBe("Eid al-Adha");
    type("Name", "Eid");
    await press("Save changes");

    await screen.findByText("Saved");
    expect(screen.queryByLabelText("Name")).toBeNull();
  });

  /**
   * @given One Holiday of a day that holds two open in the form.
   * @when The mouse is pressed on that day and released, and then dragged away from it.
   * @then The release offers the day's Holidays, and the drag moves the open one without asking.
   */
  it("offers a shared day's Holidays when a press does not move", async () => {
    const under: Holiday = {
      ...eid,
      publicId: "e0d67fb0-9562-4d94-a6d4-dce8e3ac17b6",
      name: "Alexandria day",
      secondName: null,
      startsOn: "2027-05-17",
      endsOn: "2027-05-17",
      wholeCompany: false,
    };
    renderHolidays({ items: [eid, under] });
    await loaded();
    const offered = () => screen.queryByRole("region", { name: "On Monday, 17 May 2027" });
    const openEid = () => {
      fireEvent.click(day("2027-05-17"));
      fireEvent.click(within(offered()!).getByRole("button", { name: /Eid al-Adha/ }));
    };

    openEid();
    drag("2027-05-17", "2027-05-24");
    fireEvent.pointerUp(document);
    expect(offered()).toBeNull();
    expect(screen.getByRole("button", { name: "Save new dates" })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await press("Discard");
    openEid();
    fireEvent(day("2027-05-17"), new MouseEvent("pointerdown", { bubbles: true, button: 0 }));
    fireEvent.pointerUp(document);

    expect(offered()).not.toBeNull();
  });
});

const corrector = [...all, "company-holidays:correct"];
const past: Holiday = {
  ...eid,
  publicId: "c0d67fb0-9562-4d94-a6d4-dce8e3ac17b6",
  name: "Founders Day",
  secondName: null,
  startsOn: "2027-01-10",
  endsOn: "2027-01-11",
  canChange: false,
  canCancel: false,
};
const CORRECT = "POST /api/v1/company/holidays/corrections";
const at = "2027-02-01T09:00:00.000Z";

function renderCorrecting(items: Holiday[] = [eid, running, past]) {
  const rendered = renderHolidays({ items, permissions: corrector });
  rendered.network.on("POST /api/v1/company/holidays/corrections/preview", () => ({
    status: 200,
    body: { notified: { employees: 3, managers: 1 } },
  }));
  rendered.network.on(CORRECT, () => ({ status: 200, body: past }));
  return rendered;
}

const open = async (date: string) => {
  await act(async () => {
    fireEvent.click(day(date));
  });
};
const reason = () => screen.queryByLabelText("Reason for the correction");
const bodies = (network: typeof operationNetwork.current, key: string) =>
  sent(network, key).map((call) => (call.input as { body: unknown }).body);
const values = (holiday: Holiday) => ({
  name: holiday.name,
  secondName: holiday.secondName,
  startsOn: holiday.startsOn,
  endsOn: holiday.endsOn,
  wholeCompany: true,
});

describe("Correcting past Holidays", () => {
  /**
   * @given A past Holiday and someone who may not correct.
   * @when It is opened.
   * @then It is read only and asks for no reason.
   */
  it("shows a past Holiday read only without the permission", async () => {
    renderHolidays({ items: [past] });
    await loaded();

    await open("2027-01-10");

    expect(screen.getByLabelText<HTMLInputElement>("Name").matches(":disabled")).toBe(true);
    expect(reason()).toBeNull();
    expect(screen.queryByRole("button", { name: "Remove" })).toBeNull();
  });

  /**
   * @given A past Holiday and someone who may correct.
   * @when It is made a day longer and saved, first without a reason.
   * @then The count names Managers too, and the correction is sent only with the reason.
   */
  it("corrects a past Holiday with a reason", async () => {
    const { network } = renderCorrecting();
    await loaded();
    await open("2027-01-10");
    expect(screen.getByText(/The earlier version stays in the history/)).toBeTruthy();
    expect(screen.getByText("Do not name anyone")).toBeTruthy();

    await press("One day later");
    await screen.findByText("3 employees and 1 Manager will be told.");
    await press("Save correction");
    expect(screen.getByText("Say why this is being corrected.")).toBeTruthy();
    expect(sent(network, CORRECT)).toEqual([]);
    type("Reason for the correction", "Entered a day early");
    await press("Save correction");
    await screen.findByText("Correction saved");

    expect(bodies(network, CORRECT)).toEqual([
      {
        replacesPublicId: past.publicId,
        holiday: { ...values(past), startsOn: "2027-01-11", endsOn: "2027-01-12" },
        reason: "Entered a day early",
      },
    ]);
  });

  /**
   * @given Someone who may correct.
   * @when Days before today are dragged across and saved.
   * @then The form says it is a correction and adds it as one.
   */
  it("adds a past Holiday as a correction", async () => {
    const { network } = renderCorrecting();
    await loaded();

    drag("2027-03-01", "2027-03-02");
    fireEvent.pointerUp(document);
    expect(screen.getByText(/starts before today, so it is added as a correction/)).toBeTruthy();
    type("Name", "Storm");
    type("Reason for the correction", "Forgotten");
    await submit("Add as a correction");
    await screen.findByText("Correction saved");

    expect(bodies(network, CORRECT)).toEqual([
      {
        holiday: {
          name: "Storm",
          secondName: null,
          startsOn: "2027-03-01",
          endsOn: "2027-03-02",
          wholeCompany: true,
        },
        reason: "Forgotten",
      },
    ]);
    expect(sent(network, "POST /api/v1/company/holidays")).toEqual([]);
  });

  /**
   * @given A past Holiday.
   * @when It is removed with a reason and confirmed.
   * @then The removal is sent with no Holiday in its place.
   */
  it("removes a past Holiday", async () => {
    const { network } = renderCorrecting();
    await loaded();
    await open("2027-01-10");

    await press("Remove");
    const dialog = within(screen.getByRole("dialog"));
    const confirm = dialog.getByRole<HTMLButtonElement>("button", { name: "Remove" });
    expect(confirm.disabled).toBe(true);
    await dialog.findByText("3 employees and 1 Manager will be told.");
    fireEvent.change(dialog.getByLabelText("Reason for the correction"), {
      target: { value: "Never happened" },
    });
    await act(async () => {
      fireEvent.click(confirm);
    });
    await screen.findByText("Holiday removed");

    expect(bodies(network, CORRECT)).toEqual([
      { replacesPublicId: past.publicId, reason: "Never happened" },
    ]);
  });

  /**
   * @given A running Holiday and someone who may correct.
   * @when Its last day is moved, then its name changed.
   * @then The first is an ordinary change and the second a correction.
   */
  it("corrects anything of a running Holiday but its last day", async () => {
    renderCorrecting();
    await loaded();
    await open("2027-04-20");

    expect(screen.getByRole("button", { name: "Remove" })).toBeTruthy();
    expect(reason()).toBeNull();
    type("Name", "Spring holiday");

    expect(reason()).toBeTruthy();
    expect(screen.getByRole("button", { name: "Save correction" })).toBeTruthy();
  });

  /**
   * @given A coming Holiday.
   * @when It is dragged to begin before today.
   * @then Saving it is a correction.
   */
  it("moves a coming Holiday into the past as a correction", async () => {
    renderCorrecting();
    await loaded();

    drag("2027-05-16", "2027-04-12");
    fireEvent.pointerUp(document);

    expect(screen.getByTestId("holiday-span").textContent).toContain("Mon 12 Apr");
    expect(reason()).toBeTruthy();
  });

  /**
   * @given A Holiday made by a correction of an earlier version, and one removed by one.
   * @when It is opened and its history asked for, and the removed ones too.
   * @then Each earlier version shows with its reason only then.
   */
  it("keeps corrected versions in a history that is asked for", async () => {
    const now: Holiday = {
      ...past,
      addedByCorrection: { at, reason: "Entered a day early" },
      corrected: null,
    };
    const before: Holiday = {
      ...past,
      publicId: "d0d67fb0-9562-4d94-a6d4-dce8e3ac17b6",
      name: "Founders",
      startsOn: "2027-01-09",
      endsOn: "2027-01-10",
      addedByCorrection: null,
      corrected: { at, reason: "Entered a day early", replacedByPublicId: past.publicId },
    };
    const removed: Holiday = {
      ...past,
      publicId: "e0d67fb0-9562-4d94-a6d4-dce8e3ac17b6",
      name: "Storm day",
      startsOn: "2027-03-01",
      endsOn: "2027-03-01",
      addedByCorrection: null,
      corrected: { at, reason: "Never happened", replacedByPublicId: null },
    };
    const { network } = renderCorrecting([now, before, removed]);
    await loaded();
    expect(day("2027-01-09").dataset.band).toBeUndefined();
    expect(day("2027-03-01").dataset.band).toBeUndefined();
    expect(screen.queryByText("Storm day")).toBeNull();

    await press("Removed or moved by corrections (1)");
    expect(screen.getByText("Storm day")).toBeTruthy();
    expect(screen.getByText(/Never happened/)).toBeTruthy();
    await open("2027-01-10");
    expect(screen.getByText("Corrected")).toBeTruthy();
    expect(screen.queryByText("Founders")).toBeNull();
    await press("History");

    expect(screen.getByText("Founders")).toBeTruthy();
    expect(screen.getByText(/Entered a day early/)).toBeTruthy();
    expect(sent(network, "GET /api/v1/company/holidays")[0]?.input).toEqual({
      query: { from: "2027-01-01", to: "2027-12-31", includeCorrected: true },
    });
  });

  /**
   * @given A record someone else corrected meanwhile.
   * @when A correction of it is refused.
   * @then The refusal is explained.
   */
  it("explains a refused correction", async () => {
    const { network } = renderCorrecting();
    network.on(CORRECT, () => ({
      status: 409,
      body: problemBody(409, { code: "HOLIDAY_CORRECTED" }),
    }));
    await loaded();
    await open("2027-01-10");
    await press("One day later");
    type("Reason for the correction", "Wrong day");

    await press("Save correction");

    await screen.findByText("Another correction already replaced or removed this record.");
  });

  /**
   * @given A record replaced by one that the year no longer lists.
   * @when The corrected records are asked for.
   * @then It is listed as replaced outside the year, with what it was before.
   */
  it("lists a record moved to another year", async () => {
    const gone: Holiday = {
      ...past,
      publicId: "f0d67fb0-9562-4d94-a6d4-dce8e3ac17b6",
      name: "Year end",
      addedByCorrection: { at, reason: "Wrong name" },
      corrected: { at, replacedByPublicId: "11d67fb0-9562-4d94-a6d4-dce8e3ac17b6" },
    };
    const older: Holiday = {
      ...past,
      publicId: "12d67fb0-9562-4d94-a6d4-dce8e3ac17b6",
      name: "Year's end",
      addedByCorrection: null,
      corrected: { at, replacedByPublicId: gone.publicId },
    };
    renderCorrecting([gone, older]);
    await loaded();

    await press("Removed or moved by corrections (1)");

    expect(screen.getByText("Year end")).toBeTruthy();
    expect(screen.getByText("Year's end")).toBeTruthy();
    expect(screen.getByText(/the new record is not listed in this year/)).toBeTruthy();
  });

  /**
   * @given A Holiday whose earlier version lies in the year before.
   * @when Its history is asked for.
   * @then That version shows, said to be in another year.
   */
  it("says when an earlier version is in another year", async () => {
    const now: Holiday = {
      ...past,
      addedByCorrection: { at, reason: "Wrong year" },
      corrected: null,
    };
    const before: Holiday = {
      ...past,
      publicId: "13d67fb0-9562-4d94-a6d4-dce8e3ac17b6",
      name: "Old year day",
      startsOn: "2026-12-31",
      endsOn: "2026-12-31",
      corrected: { at, replacedByPublicId: past.publicId },
    };
    const { network } = renderCorrecting([now]);
    network.on("GET /api/v1/company/holidays", (input) => ({
      status: 200,
      body: { items: JSON.stringify(input).includes('"from":"2026') ? [before] : [now] },
    }));
    await loaded();
    await open("2027-01-10");

    await press("History");

    expect(await screen.findByText("Old year day")).toBeTruthy();
    expect(screen.getByText("In 2026.")).toBeTruthy();
  });

  /**
   * @given A Holiday open while someone else corrects it.
   * @when A change of it is saved.
   * @then The form says another correction replaced it, and nothing is sent.
   */
  it("says that another correction replaced an open record", async () => {
    const { network, stored } = renderCorrecting([past]);
    await loaded();
    await open("2027-01-10");
    await press("One day later");
    type("Reason for the correction", "Wrong day");
    stored.items = [
      { ...past, corrected: { at, replacedByPublicId: "14d67fb0-9562-4d94-a6d4-dce8e3ac17b6" } },
    ];

    await press("Save correction");

    await screen.findByText("Another correction already replaced or removed this record.");
    expect(screen.queryByText(/Someone else cancelled/)).toBeNull();
    expect(sent(network, CORRECT)).toEqual([]);
  });

  /**
   * @given Someone who may correct but not add.
   * @when A new Holiday is given today or later, and then past days.
   * @then Only the past one can be sent, and the form says why.
   */
  it("adds only corrections without the permission to add", async () => {
    renderHolidays({ permissions: corrector.filter((p) => p !== "company-holidays:create") });
    await loaded();
    await press("Add holiday");
    type("Name", "Retreat");

    expect(screen.getByText(/only add a holiday that starts before today/)).toBeTruthy();
    expect(
      within(screen.getByRole("form")).getByRole<HTMLButtonElement>("button", {
        name: "Add holiday",
      }).disabled,
    ).toBe(true);

    drag("2027-03-01", "2027-03-02");
    fireEvent.pointerUp(document);

    expect(screen.queryByText(/only add a holiday that starts before today/)).toBeNull();
    expect(screen.getByRole("button", { name: "Add as a correction" })).toBeTruthy();
  });

  /**
   * @given A past Holiday.
   * @when A reason is typed to remove it and it is kept.
   * @then Nothing is left unsaved.
   */
  it("leaves nothing behind a removal not made", async () => {
    renderCorrecting();
    await loaded();
    await open("2027-01-10");
    await press("Remove");
    fireEvent.change(
      within(screen.getByRole("dialog")).getByLabelText("Reason for the correction"),
      {
        target: { value: "Never happened" },
      },
    );

    await press("Keep it");
    await open("2027-05-16");

    expect(screen.queryByText("Discard your changes?")).toBeNull();
    expect(screen.getByLabelText<HTMLInputElement>("Name").value).toBe("Eid al-Adha");
  });

  /**
   * @given A correction that tells employees and no Manager.
   * @when It is counted.
   * @then No zero is spoken.
   */
  it("leaves a zero out of the count", async () => {
    const { network } = renderCorrecting();
    network.on("POST /api/v1/company/holidays/corrections/preview", () => ({
      status: 200,
      body: { notified: { employees: 3, managers: 0 } },
    }));
    await loaded();
    await open("2027-01-10");

    await press("One day later");

    await screen.findByText("3 employees will be told.");
  });

  /**
   * @given A record moved over a new year and then removed.
   * @when The removed ones are asked for.
   * @then Its version in the other year shows under it.
   */
  it("shows a removed record's versions from another year", async () => {
    const gone: Holiday = {
      ...past,
      publicId: "15d67fb0-9562-4d94-a6d4-dce8e3ac17b6",
      name: "New Year day",
      corrected: { at, replacedByPublicId: null },
    };
    const before: Holiday = {
      ...past,
      publicId: "16d67fb0-9562-4d94-a6d4-dce8e3ac17b6",
      name: "Old year day",
      startsOn: "2026-12-31",
      endsOn: "2026-12-31",
      corrected: { at, replacedByPublicId: gone.publicId },
    };
    const { network } = renderCorrecting([gone]);
    network.on("GET /api/v1/company/holidays", (input) => ({
      status: 200,
      body: { items: JSON.stringify(input).includes('"from":"2026') ? [before] : [gone] },
    }));
    await loaded();

    await press("Removed or moved by corrections (1)");

    expect(await screen.findByText("Old year day")).toBeTruthy();
    expect(screen.getByText("In 2026.")).toBeTruthy();
  });

  /**
   * @given A corrected Holiday, and a neighbouring year that cannot be read.
   * @when Its history is asked for.
   * @then It says which earlier versions are missing.
   */
  it("says when another year's versions could not be loaded", async () => {
    const now: Holiday = { ...past, addedByCorrection: { at }, corrected: null };
    const { network } = renderCorrecting([now]);
    network.on("GET /api/v1/company/holidays", (input) =>
      JSON.stringify(input).includes('"from":"2026')
        ? { status: 500, body: problemBody(500) }
        : { status: 200, body: { items: [now] } },
    );
    await loaded();
    await open("2027-01-10");

    await press("History");

    await screen.findByText("Earlier versions from 2026 could not be loaded.");
  });
});
