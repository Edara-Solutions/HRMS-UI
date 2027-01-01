import { afterEach, beforeEach, describe, expect, it, setSystemTime, spyOn } from "bun:test";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
  useNavigate,
} from "@tanstack/react-router";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

import { AudienceSessionProvider, useCompanySession } from "@/shared/auth";
import { i18next } from "@/shared/i18n";

import { companySessionFixture } from "../../../../test/audience-fixtures";
import { clashProblem } from "../../../../test/clash-fixtures";
import { accessPolicyBody } from "../../../../test/company-organization-fixtures";
import { problemBody } from "../../../../test/operation-fakes";
import { operationNetwork } from "../../../../test/operation-request-mock";
import {
  type FixtureDay,
  period,
  scheduleDays,
  schedulePerson,
} from "../../../../test/schedule-fixtures";
import { employeeSchedulesSearchSchema } from "../model/employee-search";
import { EmployeeSchedulesPage } from "./employee-schedules-page";

window.scrollTo = () => {};

const LIST = "GET /api/v1/company/employee-schedules";
const PREVIEW = "POST /api/v1/company/users/{publicId}/day-changes/preview";
const SAVE = "POST /api/v1/company/users/{publicId}/day-changes";
const UNDO = "POST /api/v1/company/users/{publicId}/day-changes/{dayChangePublicId}/cancel";

const reads = ["employee-schedules:read", "company-access-policies:read"];
const assigns = [...reads, "company-shifts:assign"];
const changeId = "5b1c5a0e-1b1d-4c55-9a53-0d6f4a7b9c44";
const other = "f5827627-311b-4fe2-a73d-387967af596f";

const normal = { kind: "onsite" as const, periods: [{ start: "09:00", end: "17:00" }] };
const answer = {
  before: { source: "SHIFT", day: normal },
  after: { source: "DAY_CHANGE", day: { kind: "off" } },
};

/** What someone else changed since the list was first read. */
let since: Record<string, Partial<FixtureDay>> = {};

const week = (date: string): Partial<FixtureDay> =>
  since[date] ??
  (date === "2027-04-28"
    ? {
        changed: true,
        periods: [period(date, "10:00", "18:00")],
        records: {
          dayChangePublicId: changeId,
          assignmentPublicId: null,
          hoursPublicId: null,
          holidayPublicIds: [],
        },
      }
    : {});

interface Setup {
  permissions?: string[];
  path?: string;
  total?: number;
}

function show({ permissions = assigns, path = "", total = 2 }: Setup = {}) {
  const network = operationNetwork.install();
  const answers = { failing: false };
  network.on(LIST, (input) => {
    if (answers.failing) return { status: 500, body: problemBody(500) };
    const { from, to } = (input as { query: { from: string; to: string } }).query;
    const days = scheduleDays(from, to, week);
    const person = { ...schedulePerson, days, noSchedule: false, endsSoon: false };
    const asked = (input as { query: { page: number } }).query.page;
    if (asked > 1)
      return {
        status: 200,
        body: {
          from,
          to,
          counts: { noSchedule: 0, endsSoon: 0 },
          items: [],
          meta: { mode: "page", page: asked, pageSize: 10, totalItems: total, totalPages: 1 },
        },
      };
    return {
      status: 200,
      body: {
        from,
        to,
        counts: { noSchedule: 1, endsSoon: 3 },
        items: total ? [person, { ...person, publicId: other, name: "Omar Nabil" }] : [],
        meta: { mode: "page", page: 1, pageSize: 10, totalItems: total, totalPages: total ? 1 : 0 },
      },
    };
  });
  network.on("GET /api/v1/company/access-policy", () => ({
    status: 200,
    body: accessPolicyBody("NORMAL"),
  }));
  network.on("GET /api/v1/company/notifications/unread-count", () => ({
    status: 200,
    body: { unreadCount: 0 },
  }));
  network.on(PREVIEW, () => ({
    status: 200,
    body: { ...answer, replacedPublicId: null, notified: { employee: true, manager: true } },
  }));
  network.on(SAVE, () => ({
    status: 201,
    body: {
      ...answer,
      dayChange: {
        publicId: changeId,
        date: "2027-04-29",
        day: { kind: "off" },
        state: "SCHEDULED",
        cancelledAt: null,
      },
    },
  }));
  useCompanySession.getState().setSession(companySessionFixture({ permissions }));

  const root = createRootRoute({ component: Outlet });
  const page = createRoute({
    getParentRoute: () => root,
    path: "/company/employee-schedules",
    validateSearch: employeeSchedulesSearchSchema.parse,
    component: function Page() {
      const navigate = useNavigate();
      return (
        <EmployeeSchedulesPage
          search={page.useSearch()}
          onSearch={(next) =>
            void navigate({ to: "/company/employee-schedules", search: next, replace: true })
          }
        />
      );
    },
  });
  const router = createRouter({
    routeTree: root.addChildren([page]),
    history: createMemoryHistory({ initialEntries: [`/company/employee-schedules${path}`] }),
  });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <AudienceSessionProvider audience="company">
        <RouterProvider router={router as never} />
      </AudienceSessionProvider>
    </QueryClientProvider>,
  );
  const sent = (key: string) => network.calls.filter((call) => call.key === key).at(-1)?.input;
  return { network, router, answers, sent, client };
}

const table = () => screen.findByRole("table");
/** The table is first on the page; the narrow list repeats one day. */
const dayOf = async (name: RegExp) => within(await table()).getByRole("button", { name });
const panel = () => screen.getByRole("complementary");
const save = () => within(panel()).getByRole("button", { name: "Save" });
const dayOff = () => fireEvent.click(within(panel()).getByRole("radio", { name: "Off" }));

beforeEach(async () => {
  setSystemTime(new Date("2027-04-27T11:20:00Z"));
  await i18next.changeLanguage("en");
});

afterEach(() => {
  since = {};
  cleanup();
  setSystemTime();
  useCompanySession.getState().clearSession();
});

describe("Employee schedules", () => {
  /**
   * @given A reader who may see schedules and not assign Shifts.
   * @when The page opens.
   * @then The week is a table with no day to press, and the counts are not links.
   */
  it("is read-only without the right to assign", async () => {
    show({ permissions: reads });
    const shown = await table();
    expect(within(shown).queryAllByRole("button")).toEqual([]);
    expect(screen.getByText("1 with no schedule today")).toBeTruthy();
    expect(screen.queryByRole("link", { name: /no schedule today/ })).toBeNull();
  });

  /**
   * @given A holder of the right to assign.
   * @when The page opens.
   * @then Each count leads to the people list filtered to it, and each day names person and date.
   */
  it("leads to the people to assign, and offers each day", async () => {
    show({ path: "?q=sa" });
    const link = await screen.findByRole("link", { name: "3 ending within 14 days" });
    expect(link.getAttribute("href")).toContain("/company/shift-assignments?");
    expect(link.getAttribute("href")).toContain("only=ends-soon");
    expect(link.getAttribute("href")).toContain("q=sa");
    expect(await dayOf(/^Sara Ahmed, Thursday 29 April/)).toBeTruthy();
    const tabbed = within(await table())
      .getAllByRole("button")
      .filter((button) => button.tabIndex === 0);
    expect(tabbed).toHaveLength(1);
  });

  /**
   * @given A day with the focus.
   * @when The arrow keys are pressed.
   * @then Focus moves along the week and between people.
   */
  it("moves between days with the arrows", async () => {
    show();
    const first = await dayOf(/^Sara Ahmed, Tuesday 27 April/);
    first.focus();
    fireEvent.keyDown(first, { key: "ArrowRight" });
    expect(document.activeElement?.getAttribute("aria-label")).toStartWith(
      "Sara Ahmed, Wednesday 28 April",
    );
    fireEvent.keyDown(document.activeElement as Element, { key: "ArrowDown" });
    expect(document.activeElement?.getAttribute("aria-label")).toStartWith(
      "Omar Nabil, Wednesday 28 April",
    );
  });

  /**
   * @given A day at the office, opened.
   * @when It is made a day off and saved.
   * @then Who is told is said first, the change is sent, the list is read again, and focus returns.
   */
  it("changes one day and says what was done", async () => {
    const view = show();
    const day = await dayOf(/^Sara Ahmed, Thursday 29 April/);
    fireEvent.click(day);
    expect(save()).toHaveProperty("disabled", true);
    dayOff();
    await within(panel()).findByText(
      "Sara Ahmed and their Manager will be notified in the portal.",
    );
    const read = view.network.calls.filter((call) => call.key === LIST).length;
    fireEvent.click(save());
    await screen.findByText("Saved Sara Ahmed's Thursday 29 April.");
    expect(view.sent(SAVE)).toMatchObject({ body: { date: "2027-04-29", kind: "off" } });
    expect(view.network.calls.filter((call) => call.key === LIST).length).toBeGreaterThan(read);
    expect(screen.queryByRole("complementary")).toBeNull();
    await waitFor(() =>
      expect(document.activeElement?.getAttribute("data-day")).toContain("04-29"),
    );
  });

  /**
   * @given Something entered for a day.
   * @when The save is refused because the day changed, and another day is then pressed.
   * @then What was entered is kept, and leaving it is asked about.
   */
  it("keeps what was entered through a refusal, and asks before losing it", async () => {
    const view = show();
    view.network.on(SAVE, () => ({ status: 409, body: problemBody(409) }));
    fireEvent.click(await dayOf(/^Sara Ahmed, Thursday 29 April/));
    dayOff();
    await waitFor(() => expect(save()).toHaveProperty("disabled", false));
    fireEvent.click(save());
    await within(panel()).findByText(/changed by someone else/);
    expect(within(panel()).getByRole("radio", { name: "Off" })).toHaveProperty("checked", true);
    fireEvent.click(await dayOf(/^Sara Ahmed, Friday 30 April/));
    expect(screen.getByRole("dialog").textContent).toContain("Discard what you entered?");
    fireEvent.click(screen.getByRole("button", { name: "Keep editing" }));
    expect(panel().getAttribute("aria-label")).toContain("29 April");
  });

  /**
   * @given A future day that has a change.
   * @when It is opened and undone.
   * @then The change is cancelled.
   */
  it("undoes a future change", async () => {
    const view = show();
    view.network.on(UNDO, () => ({
      status: 200,
      body: {
        ...answer,
        dayChange: {
          publicId: changeId,
          date: "2027-04-28",
          day: normal,
          state: "CANCELLED",
          cancelledAt: "2027-04-27T11:20:00.000Z",
        },
      },
    }));
    fireEvent.click(await dayOf(/^Sara Ahmed, Wednesday 28 April/));
    fireEvent.click(within(panel()).getByRole("button", { name: "Undo this change" }));
    await screen.findByText("Undid the change to Sara Ahmed's Wednesday 28 April.");
    expect(view.sent(UNDO)).toMatchObject({ params: { dayChangePublicId: changeId } });
  });

  /**
   * @given A past day.
   * @when Someone who may correct opens it, and someone who may not.
   * @then It is read-only, with the way to the correction for the first only.
   */
  it("sends a past day to the correction screen, for those who may correct", async () => {
    show({ permissions: [...assigns, "company-shifts:correct"], path: "?from=2027-04-20" });
    fireEvent.click(await dayOf(/^Sara Ahmed, Wednesday 21 April/));
    expect(within(panel()).queryByRole("radio")).toBeNull();
    const link = within(panel()).getByRole("link", { name: "Correct in Sara Ahmed's history" });
    expect(link.getAttribute("href")).toContain(`history=${schedulePerson.publicId}`);
    cleanup();
    show({ path: "?from=2027-04-20" });
    fireEvent.click(await dayOf(/^Sara Ahmed, Wednesday 21 April/));
    expect(within(panel()).queryByRole("link")).toBeNull();
    expect(panel().textContent).toContain("You cannot make corrections.");
  });

  /**
   * @given A filter that matches nobody.
   * @when The filters are cleared.
   * @then The address loses them.
   */
  it("keeps the filters in the address, and offers to clear them", async () => {
    const view = show({ total: 0 });
    fireEvent.click(await screen.findByRole("button", { name: "No schedule" }));
    await screen.findByText("No one matches.");
    expect(view.router.state.location.search).toMatchObject({ only: "no-schedule" });
    expect(view.sent(LIST)).toMatchObject({ query: { only: "no-schedule" } });
    const [clear] = screen.getAllByRole("button", { name: "Clear filters" });
    fireEvent.click(clear as HTMLElement);
    await waitFor(() => expect(view.router.state.location.search).toEqual({}));
  });
  /**
   * @given New hours that would overlap the next day's.
   * @when They are previewed.
   * @then The clash is explained, nothing can be saved and the hours stay as entered.
   */
  it("explains a clash and keeps the entries", async () => {
    const view = show();
    view.network.on(PREVIEW, () => ({
      status: 422,
      body: problemBody(422, clashProblem(["/body/periods"])),
    }));
    fireEvent.click(await dayOf(/^Sara Ahmed, Thursday 29 April/));
    fireEvent.click(within(panel()).getByRole("radio", { name: "Remote" }));
    const alert = await within(panel()).findByRole("alert");
    expect(alert.textContent).toContain("Sara Ahmed");
    expect(save()).toHaveProperty("disabled", true);
    expect(within(panel()).getByRole("radio", { name: "Remote" })).toHaveProperty("checked", true);
  });

  /**
   * @given Someone who has left since the list was read.
   * @when A change for them is previewed.
   * @then The form says that they have left or that the day is now past.
   */
  it("says both reasons the server may have for refusing a date", async () => {
    const view = show();
    view.network.on(PREVIEW, () => ({
      status: 422,
      body: problemBody(422, { invalidParams: ["/date"] }),
    }));
    fireEvent.click(await dayOf(/^Sara Ahmed, Thursday 29 April/));
    dayOff();
    await within(panel()).findByText(
      "Sara Ahmed's day can no longer be changed: they have left, or the day is now past.",
    );
  });

  /**
   * @given A list that could not be read.
   * @when It is asked for again.
   * @then The week is shown.
   */
  it("offers to read a failed list again", async () => {
    const view = show();
    view.answers.failing = true;
    await screen.findByText("The schedule could not be loaded.");
    view.answers.failing = false;
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await table()).toBeTruthy();
  });

  /**
   * @given A preview of a day off on screen.
   * @when Remote is chosen instead and its preview is still on the way.
   * @then The old preview is gone and nothing can be saved until the new one is there.
   */
  it("never shows the preview of an earlier choice", async () => {
    const view = show();
    fireEvent.click(await dayOf(/^Sara Ahmed, Thursday 29 April/));
    dayOff();
    await within(panel()).findByText(/→ Off/);
    view.network.on(PREVIEW, () => new Promise(() => {}));
    fireEvent.click(within(panel()).getByRole("radio", { name: "Remote" }));
    expect(within(panel()).queryByText(/→/)).toBeNull();
    expect(save()).toHaveProperty("disabled", true);
  });

  /**
   * @given A reader of Branches and Departments.
   * @when The page opens.
   * @then Each filter says that all are shown, and keeps its name.
   */
  it("names the filters by what they hold", async () => {
    const view = show({
      permissions: [...assigns, "company-branches:read", "company-departments:read"],
    });
    view.network.on("GET /api/v1/company/branches", () => ({ status: 200, body: { items: [] } }));
    view.network.on("GET /api/v1/company/departments", () => ({
      status: 200,
      body: { items: [] },
    }));
    await table();
    expect(screen.getByLabelText("Branch").textContent).toContain("All Branches");
    expect(screen.getByLabelText("Department").textContent).toContain("All Departments");
  });

  /**
   * @given A save refused because it would clash with another day.
   * @when The other day is fixed and Save is pressed again.
   * @then The same entries are sent again.
   */
  it("sends the same entries again after a refused save", async () => {
    const view = show();
    const saved = () => view.network.calls.filter((call) => call.key === SAVE).length;
    view.network.on(SAVE, () => ({
      status: 422,
      body: problemBody(422, clashProblem(["/body/periods"])),
    }));
    fireEvent.click(await dayOf(/^Sara Ahmed, Thursday 29 April/));
    dayOff();
    await waitFor(() => expect(save()).toHaveProperty("disabled", false));
    fireEvent.click(save());
    await within(panel()).findByRole("alert");
    await waitFor(() => expect(save()).toHaveProperty("disabled", false));
    fireEvent.click(save());
    await waitFor(() => expect(saved()).toBe(2));
  });

  /**
   * @given A change that cannot be undone, as it would clash.
   * @when The day is then entered anew.
   * @then The refusal goes and what is entered can be saved.
   */
  it("drops a refused undo on the next edit", async () => {
    const view = show();
    view.network.on(UNDO, () => ({
      status: 422,
      body: problemBody(422, clashProblem(["/body/periods"])),
    }));
    fireEvent.click(await dayOf(/^Sara Ahmed, Wednesday 28 April/));
    fireEvent.click(within(panel()).getByRole("button", { name: "Undo this change" }));
    await within(panel()).findByRole("alert");
    dayOff();
    await waitFor(() => expect(save()).toHaveProperty("disabled", false));
    expect(within(panel()).queryByRole("alert")).toBeNull();
  });

  /**
   * @given A change ready to save.
   * @when Save is pressed twice at once.
   * @then It is sent once.
   */
  it("sends one save for a double click", async () => {
    const view = show();
    fireEvent.click(await dayOf(/^Sara Ahmed, Thursday 29 April/));
    dayOff();
    await waitFor(() => expect(save()).toHaveProperty("disabled", false));
    const button = save();
    fireEvent.click(button);
    fireEvent.click(button);
    await screen.findByText("Saved Sara Ahmed's Thursday 29 April.");
    expect(view.network.calls.filter((call) => call.key === SAVE)).toHaveLength(1);
  });

  /**
   * @given A form opened and left as it was.
   * @when A colleague makes that day a day off and the list is read again.
   * @then The form takes the new day and says nothing of lost entries.
   */
  it("follows a day changed meanwhile while nothing is entered", async () => {
    const view = show();
    fireEvent.click(await dayOf(/^Sara Ahmed, Thursday 29 April/));
    since = { "2027-04-29": { kind: "day-off", periods: [] } };
    await view.client.invalidateQueries();
    await waitFor(() =>
      expect(within(panel()).getByRole("radio", { name: "Off" })).toHaveProperty("checked", true),
    );
    expect(panel().textContent).not.toContain("has changed since you opened it");
  });

  /**
   * @given Something entered for a day.
   * @when A colleague changes that day and the list is read again.
   * @then The entries stay and the form says that the day changed.
   */
  it("keeps what was entered when the day changes meanwhile", async () => {
    const view = show();
    fireEvent.click(await dayOf(/^Sara Ahmed, Thursday 29 April/));
    fireEvent.click(within(panel()).getByRole("radio", { name: "Remote" }));
    since = { "2027-04-29": { kind: "day-off", periods: [] } };
    await view.client.invalidateQueries();
    await within(panel()).findByText(/has changed since you opened it/);
    expect(within(panel()).getByRole("radio", { name: "Remote" })).toHaveProperty("checked", true);
  });

  /**
   * @given An address naming a page past the last, as when people have left.
   * @when The page opens.
   * @then The last page is shown.
   */
  it("shows the last page for a page past the end", async () => {
    const view = show({ path: "?page=5" });
    expect(await dayOf(/^Sara Ahmed, Thursday 29 April/)).toBeTruthy();
    expect(view.sent(LIST)).toMatchObject({ query: { page: 1 } });
  });

  /**
   * @given A week of two people.
   * @when An arrow key moves to the next day.
   * @then The rest of the table is not drawn again.
   */
  it("redraws only the two days an arrow moves between", async () => {
    show();
    const first = await dayOf(/^Sara Ahmed, Tuesday 27 April/);
    act(() => first.focus());
    const words = spyOn(i18next, "t");
    fireEvent.keyDown(first, { key: "ArrowRight" });
    expect(words.mock.calls.length).toBeLessThan(50);
    words.mockRestore();
  });

  /**
   * @given A day with something entered and previewed.
   * @when A colleague changes that day and the list is read again.
   * @then The entries are previewed again, against the day as it is now.
   */
  it("asks for a new preview when the day changes meanwhile", async () => {
    since = {};
    const view = show();
    const previews = () => view.network.calls.filter((call) => call.key === PREVIEW).length;
    fireEvent.click(await dayOf(/^Sara Ahmed, Thursday 29 April/));
    dayOff();
    await waitFor(() => expect(save()).toHaveProperty("disabled", false));
    expect(previews()).toBe(1);
    since = { "2027-04-29": { periods: [period("2027-04-29", "11:00", "15:00")] } };
    // The list alone, as a notice does: nothing else asks for the preview again.
    await act(() =>
      view.client.invalidateQueries({
        predicate: ({ queryKey }) => !/preview/i.test(JSON.stringify(queryKey)),
      }),
    );
    await waitFor(() => expect(previews()).toBe(2));
    since = {};
  });

  /**
   * @given A future day that has a change.
   * @when Something else is entered, and then taken back.
   * @then Undo says it may send a notice, and waits with its reason while something is entered.
   */
  it("keeps typed entries from an undo", async () => {
    show();
    fireEvent.click(await dayOf(/^Sara Ahmed, Wednesday 28 April/));
    const undo = () => within(panel()).getByRole("button", { name: "Undo this change" });
    expect(undo()).toHaveProperty("disabled", false);
    expect(within(panel()).getByText("Undoing may also send a notice.")).toBeTruthy();
    const was = within(panel()).getByRole("radio", { checked: true });
    dayOff();
    expect(undo()).toHaveProperty("disabled", true);
    expect(
      within(panel()).getByText("To undo, first save or discard what you entered."),
    ).toBeTruthy();
    fireEvent.click(was);
    expect(undo()).toHaveProperty("disabled", false);
  });

  /**
   * @given A day form, in a Company that has become read-only.
   * @when Its preview is refused for that.
   * @then The form says the day cannot be changed here, and offers no save.
   */
  it("stops offering a change once a preview is refused as read-only", async () => {
    const view = show();
    fireEvent.click(await dayOf(/^Sara Ahmed, Thursday 29 April/));
    view.network.on(PREVIEW, () => ({
      status: 403,
      body: problemBody(403, { code: "COMPANY_ACCESS_DENIED", mode: "READ_ONLY" }),
    }));
    view.network.on("GET /api/v1/company/access-policy", () => ({
      status: 200,
      body: accessPolicyBody("READ_ONLY"),
    }));
    dayOff();
    await within(panel()).findByText("This day cannot be changed here.");
    expect(within(panel()).queryByRole("button", { name: "Save" })).toBeNull();
  });

  /**
   * @given A future day off that has a change.
   * @when On site is chosen, which fills in hours, and then Off again.
   * @then Nothing counts as entered, so the change can still be undone.
   */
  it("counts a day off chosen again as nothing entered", async () => {
    since = {
      "2027-04-28": {
        kind: "day-off",
        changed: true,
        periods: [],
        records: {
          dayChangePublicId: changeId,
          assignmentPublicId: null,
          hoursPublicId: null,
          holidayPublicIds: [],
        },
      },
    };
    show();
    fireEvent.click(await dayOf(/^Sara Ahmed, Wednesday 28 April/));
    fireEvent.click(within(panel()).getByRole("radio", { name: "On site" }));
    dayOff();
    expect(within(panel()).getByRole("button", { name: "Undo this change" })).toHaveProperty(
      "disabled",
      false,
    );
    since = {};
  });
});
