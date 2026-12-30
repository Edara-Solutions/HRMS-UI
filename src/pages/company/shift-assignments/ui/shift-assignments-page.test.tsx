import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  onTestFinished,
  setSystemTime,
} from "bun:test";

import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";

import { ContractViolation } from "@/shared/api";
import { useCompanySession } from "@/shared/auth";
import { usePreferencesStore } from "@/shared/config";
import { i18next } from "@/shared/i18n";

import { clash, clashProblem } from "../../../../test/clash-fixtures";
import { problemBody } from "../../../../test/operation-fakes";
import {
  assignmentPreviewBody,
  branchId,
  departmentId,
  peopleSchedulesBody,
  period,
  scheduledIds,
  scheduledPerson,
  type SchedulePeriod,
  shiftIds,
  unscheduledPerson,
} from "../../../../test/shift-assignment-fixtures";
import {
  all,
  askedPeople,
  ASSIGN,
  choose,
  chooseShift,
  happens,
  later,
  PEOPLE,
  pickDate,
  press,
  PREVIEW,
  renderPage,
  saveButton,
  says,
  sent,
  shift,
  turnChangesOff,
  twoShifts,
} from "./page-harness";

beforeEach(() => setSystemTime(new Date("2026-12-29T09:00:00.000Z")));

afterEach(async () => {
  cleanup();
  setSystemTime();
  useCompanySession.getState().clearSession();
  usePreferencesStore.setState({ locale: "en", clock: "24h" });
  await i18next.changeLanguage("en");
});

describe("Shift assignments list", () => {
  /**
   * @given Someone on a Shift with a later one planned, and someone with none.
   * @when The page is opened.
   * @then Each row says the current Shift, until when, what comes next, or "No schedule".
   */
  it("shows what each person works now and next", async () => {
    renderPage({
      people: [
        scheduledPerson({
          endsSoon: true,
          current: period("office", "2026-12-29", "2027-01-02"),
          next: period("night", "2027-01-03"),
        }),
        unscheduledPerson(),
      ],
    });

    const rows = await screen.findAllByRole("row");
    expect(rows[1]).toHaveTextContent("Omar Nabil");
    expect(rows[1]).toHaveTextContent("EMP-7 · Cairo, Finance");
    expect(rows[1]).toHaveTextContent("Office");
    expect(rows[1]).toHaveTextContent("2 Jan 2027");
    expect(rows[1]).toHaveTextContent("Ends soon");
    expect(rows[1]).toHaveTextContent("3 Jan 2027: Night");
    expect(rows[2]).toHaveTextContent("No schedule");
  });

  /**
   * @given An address holding a search, three filters, a chip and a page.
   * @when It is opened.
   * @then The Company's day and all of them are asked for, and the form shows them.
   */
  it("reads the whole view from the address", async () => {
    const { network } = renderPage({
      search: `?q=om&branch=${branchId}&department=${departmentId}&shift=${shiftIds.office}&only=ends-soon&page=2`,
    });

    await screen.findByRole("searchbox");
    await waitFor(() =>
      expect(askedPeople(network)).toEqual({
        query: {
          from: "2026-12-29",
          to: "2026-12-29",
          search: "om",
          branchPublicId: branchId,
          departmentPublicId: departmentId,
          shiftPublicId: shiftIds.office,
          only: "ends-soon",
          page: 2,
          pageSize: 25,
        },
      }),
    );
    expect(screen.getByRole("searchbox")).toHaveValue("om");
    expect(await screen.findByRole("button", { name: /Ends soon/ })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await waitFor(() =>
      expect(screen.getByRole("combobox", { name: "Branch" })).toHaveTextContent("Cairo"),
    );
  });

  /**
   * @given The list.
   * @when A name is typed, a filter is chosen and a chip is pressed, then the browser goes back.
   * @then Each is written to the address, the page starts again, and the search box follows it.
   */
  it("writes search, filters and chips to the address", async () => {
    const { router } = renderPage({ search: "?page=3" });

    fireEvent.change(await screen.findByRole("searchbox"), { target: { value: "mona" } });
    await waitFor(() => expect(router.state.location.search).toEqual({ q: "mona" }), later);
    fireEvent.click(screen.getByRole("combobox", { name: "Department" }));
    fireEvent.click(await screen.findByRole("option", { name: "Finance" }));
    await waitFor(() =>
      expect(router.state.location.search).toEqual({ q: "mona", department: departmentId }),
    );
    fireEvent.click(await screen.findByRole("button", { name: "No schedule (1)" }));
    await waitFor(() =>
      expect(router.state.location.search).toEqual({
        q: "mona",
        department: departmentId,
        only: "no-schedule",
      }),
    );

    // Typing replaces its entry, so two steps back undo the two choices.
    act(() => router.history.go(-2));
    await waitFor(() => expect(router.state.location.search).toEqual({ q: "mona" }));

    act(() => void router.navigate({ to: "/company/shift-assignments", search: {} }));
    await waitFor(() => expect(screen.getByRole("searchbox")).toHaveValue(""));
  });

  /**
   * @given A name just typed, not yet in the address.
   * @when A quick filter is pressed before it gets there.
   * @then Both end up in the address.
   */
  it("keeps a filter chosen while the search is still on its way", async () => {
    const { router } = renderPage();

    fireEvent.change(await screen.findByRole("searchbox"), { target: { value: "mona" } });
    fireEvent.click(await screen.findByRole("button", { name: "No schedule (1)" }));

    await waitFor(
      () => expect(router.state.location.search).toEqual({ q: "mona", only: "no-schedule" }),
      later,
    );
  });

  /**
   * @given More people than one page holds.
   * @when The next page is opened, and then a page past the last one.
   * @then The address holds the page, and a page without people gives way to the last one.
   */
  it("turns pages and leaves an empty one", async () => {
    const { network, router } = renderPage();
    network.on(PEOPLE, (input) => {
      const page = (input as { query: { page: number } }).query.page;
      return {
        status: 200,
        body: peopleSchedulesBody(page > 2 ? [] : [scheduledPerson()], {
          page,
          totalItems: 26,
          totalPages: 2,
        }),
      };
    });

    fireEvent.click(await screen.findByRole("button", { name: "Next" }));
    await waitFor(() => expect(router.state.location.search).toEqual({ page: 2 }));
    act(() => void router.navigate({ to: "/company/shift-assignments", search: { page: 9 } }));
    await waitFor(() =>
      expect(network.calls.map((call) => call.input)).toContainEqual(
        expect.objectContaining({ query: expect.objectContaining({ page: 9 }) }),
      ),
    );
    await waitFor(() => expect(router.state.location.search).toEqual({ page: 2 }), later);
  });

  /**
   * @given Counts from the server.
   * @when The list is shown.
   * @then Both quick filters carry their count.
   */
  it("counts people with no schedule and ending soon", async () => {
    renderPage({ people: [unscheduledPerson(), scheduledPerson({ endsSoon: true })] });

    expect(await screen.findByRole("button", { name: "No schedule (1)" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Ends soon (1)" })).toBeVisible();
    expect(screen.getByText("2 people")).toBeVisible();
  });

  /**
   * @given A Company with no people.
   * @when The page is opened.
   * @then It says so.
   */
  it("says when there are no people", async () => {
    renderPage({ people: [] });

    expect(await screen.findByText("No people yet")).toBeVisible();
  });

  /**
   * @given Filters that match nobody.
   * @when They are cleared.
   * @then The address holds no filter.
   */
  it("offers to clear filters that match nobody", async () => {
    const { router } = renderPage({ people: [], search: "?q=zz" });

    expect(await screen.findByText("No one matches.")).toBeVisible();
    press("Clear filters");
    await waitFor(() => expect(router.state.location.search).toEqual({}));
  });

  /**
   * @given A list that cannot be read.
   * @when Trying again works.
   * @then The people appear.
   */
  it("says the list failed and tries again", async () => {
    const { network } = renderPage();
    network.on(PEOPLE, () => {
      throw new Error("offline");
    });

    expect(await screen.findByText("The list could not be loaded.")).toBeVisible();
    network.on(PEOPLE, () => ({ status: 200, body: peopleSchedulesBody([scheduledPerson()]) }));
    press("Try again");
    expect(await screen.findAllByText("Omar Nabil")).not.toHaveLength(0);
    expect(document.body).not.toHaveTextContent("internal-detail-canary");
  });

  /**
   * @given A list still being read.
   * @when The page is shown.
   * @then It says it is loading.
   */
  it("says it is loading", async () => {
    const { network } = renderPage();
    network.on(PEOPLE, () => new Promise(() => {}));

    expect(await screen.findByRole("status", { name: "Loading people" })).toBeInTheDocument();
  });

  /**
   * @given A Company with people and no Shift.
   * @when The page is opened.
   * @then It says to add one first and offers the way.
   */
  it("points to adding the first Shift", async () => {
    renderPage({ shifts: [] });

    expect(await screen.findByText("Add a Shift first")).toBeVisible();
    expect(screen.getByRole("button", { name: "Add shift" })).toBeVisible();
  });
});

describe("Assigning one person", () => {
  /**
   * @given Someone chosen.
   * @when A Shift is picked for today.
   * @then The preview asks for today, says the effect and who is told, and save sends the same.
   */
  it("assigns from today", async () => {
    const { network } = renderPage();
    const panel = await choose("Omar Nabil");
    expect(within(panel).getByRole("heading")).toHaveTextContent("Assign a Shift to Omar Nabil");
    expect(saveButton()).toBeDisabled();

    await chooseShift(panel, /Night/);
    await says("Omar Nabil works Night from 29 Dec 2026.");
    expect(happens()).toHaveTextContent(
      "Omar Nabil and their Manager will be notified in the portal.",
    );
    expect(panel).not.toHaveTextContent(/clash/i);
    await waitFor(() => expect(saveButton()).toBeEnabled());
    fireEvent.click(saveButton());

    await waitFor(() => expect(screen.queryByRole("complementary")).not.toBeInTheDocument(), later);
    const body = { shiftPublicId: shiftIds.night, startsOn: "2026-12-29" };
    expect(sent(network, PREVIEW)).toEqual({ params: { publicId: scheduledIds.omar }, body });
    expect(sent(network, ASSIGN)).toEqual({ params: { publicId: scheduledIds.omar }, body });
    expect(screen.getByText("Omar Nabil is assigned Night from 29 Dec 2026.")).toBeVisible();
    expect(network.count(PEOPLE)).toBeGreaterThan(1);
    await waitFor(() =>
      expect(document.activeElement).toHaveAccessibleName("Assign Shift to Omar Nabil"),
    );
  });

  /**
   * @given A Company with more Shifts than are shown at once.
   * @when One is searched for and chosen.
   * @then Its hours are said and it is what the preview asks about.
   */
  it("searches a long list of Shifts", async () => {
    const many = Array.from({ length: 6 }, (_, index) =>
      shift(`c2d67fb0-9562-4d94-a6d4-dce8e3ac170${index}`, `Desk ${index}`, `مكتب ${index}`),
    );
    const { network } = renderPage({ shifts: [...many, ...twoShifts] });
    const panel = await choose("Omar Nabil");

    fireEvent.click(await within(panel).findByRole("combobox", { name: "Shift" }));
    fireEvent.change(within(panel).getByPlaceholderText("Search Shifts"), {
      target: { value: "nig" },
    });
    expect(within(panel).queryByRole("option", { name: "Office" })).not.toBeInTheDocument();
    fireEvent.click(within(panel).getByRole("option", { name: "Night" }));

    await says("Omar Nabil works Night");
    expect(panel).toHaveTextContent("Sunday to Thursday 09:00 to 17:00");
    expect(sent(network, PREVIEW)).toMatchObject({ body: { shiftPublicId: shiftIds.night } });
  });

  /**
   * @given Someone chosen.
   * @when A Shift is set from a later date.
   * @then That date is sent.
   */
  it("assigns from a date", async () => {
    const { network } = renderPage();
    network.on(PREVIEW, () => ({
      status: 200,
      body: assignmentPreviewBody({
        periods: [
          period("office", "2026-12-29", "2027-01-02"),
          period("night", "2027-01-03", null, null),
        ],
        notified: { employee: true, manager: false },
      }),
    }));
    const panel = await choose("Omar Nabil");
    await chooseShift(panel, /Night/);
    press("On a date", panel);
    await pickDate("From date", 1, /^Sunday,? 3 January 2027$/);

    await says("Omar Nabil works Night from 3 Jan 2027.");
    expect(happens()).toHaveTextContent("Omar Nabil will be notified in the portal.");
    expect(sent(network, PREVIEW)).toEqual({
      params: { publicId: scheduledIds.omar },
      body: { shiftPublicId: shiftIds.night, startsOn: "2027-01-03" },
    });
  });

  /**
   * @given Someone chosen.
   * @when A Shift is set only for a while.
   * @then Both days are sent and the preview says when the normal Shift resumes.
   */
  it("assigns for a while and says when the normal Shift resumes", async () => {
    const { network } = renderPage();
    network.on(PREVIEW, () => ({
      status: 200,
      body: assignmentPreviewBody({
        periods: [
          period("office", "2026-12-29", "2027-01-02"),
          period("night", "2027-01-03", "2027-01-09", null),
          period("office", "2027-01-10"),
        ],
        notified: { employee: false, manager: false },
      }),
    }));
    const panel = await choose("Omar Nabil");
    await chooseShift(panel, /Night/);
    press("Only for a while", panel);
    await pickDate("From date", 1, /^Sunday,? 3 January 2027$/);
    await pickDate("To date", 0, /^Saturday,? 9 January 2027$/);

    await says("Omar Nabil works Night from 3 Jan 2027 to 9 Jan 2027.");
    expect(happens()).toHaveTextContent("Office resumes 10 Jan 2027.");
    expect(happens()).toHaveTextContent("Nobody will be notified.");
    await waitFor(() => expect(saveButton()).toBeEnabled());
    fireEvent.click(saveButton());
    await waitFor(() =>
      expect(sent(network, ASSIGN)).toEqual({
        params: { publicId: scheduledIds.omar },
        body: { shiftPublicId: shiftIds.night, startsOn: "2027-01-03", endsOn: "2027-01-09" },
      }),
    );
  });

  /**
   * @given A preview on screen.
   * @when The form changes and the new answer has not arrived.
   * @then The old answer is gone and saving is not possible.
   */
  it("cannot save while the preview is not of the form", async () => {
    const { network } = renderPage();
    const panel = await choose("Omar Nabil");
    await chooseShift(panel, /Night/);
    await waitFor(() => expect(saveButton()).toBeEnabled(), later);

    network.on(PREVIEW, () => new Promise(() => {}));
    await chooseShift(panel, /Office/);

    expect(saveButton()).toBeDisabled();
    expect(happens()).toHaveTextContent("Checking this change…");
    expect(happens()).not.toHaveTextContent("Night");
  });

  /**
   * @given A preview that cannot be read.
   * @when It is tried again.
   * @then The effect is shown and saving is possible.
   */
  it("says the check failed and tries again", async () => {
    const { network } = renderPage();
    network.on(PREVIEW, () => ({ status: 500, body: problemBody(500) }));
    const panel = await choose("Omar Nabil");
    await chooseShift(panel, /Night/);

    await says("Could not check this change. Try again.");
    expect(saveButton()).toBeDisabled();
    network.on(PREVIEW, () => ({ status: 200, body: assignmentPreviewBody() }));
    press("Try again", panel);
    await says("Omar Nabil works Night");
  });

  /**
   * @given A server error that answers with a page instead of a problem.
   * @when The preview is read and then tried again.
   * @then It offers to try again, not to refresh.
   */
  it("tries again after a passing server error without a readable answer", async () => {
    const { network } = renderPage();
    network.on(PREVIEW, () => {
      throw new ContractViolation({
        audience: "company",
        key: PREVIEW,
        phase: "response",
        status: 502,
      });
    });
    const panel = await choose("Omar Nabil");
    await chooseShift(panel, /Night/);

    await says("Could not check this change. Try again.");
    network.on(PREVIEW, () => ({ status: 200, body: assignmentPreviewBody() }));
    press("Try again", panel);
    await says("Omar Nabil works Night");
  });

  /**
   * @given A portal older than the server, whose answer is outside its contract.
   * @when The preview is read, in either language.
   * @then It asks for the page to be refreshed and offers nothing that cannot help.
   */
  it("asks for a refresh when the preview is outside the contract", async () => {
    const { network } = renderPage();
    network.on(PREVIEW, () => ({ status: 200, body: {} }));
    const panel = await choose("Omar Nabil");
    await chooseShift(panel, /Night/);

    await says("Refresh the page and try again.");
    expect(within(panel).queryByRole("button", { name: "Try again" })).not.toBeInTheDocument();
    expect(saveButton()).toBeDisabled();

    usePreferencesStore.setState({ locale: "ar" });
    await i18next.changeLanguage("ar");
    await waitFor(() => expect(panel).toHaveTextContent("حدّث الصفحة ثم حاول مرة أخرى."));
  });

  /**
   * @given A refusal about the first day or the last day.
   * @when The preview answers it.
   * @then It is said in words at that field, and what was chosen stays.
   */
  it.each([
    ["startsOn", { hireDate: "2027-02-01" }, "They are hired on 1 Feb 2027."],
    ["startsOn", {}, "This date was not accepted."],
    ["endsOn", {}, "They would return to a deleted Shift. Remove the last day."],
  ])("marks a refused %s at its field", async (field, patch, message) => {
    const { network } = renderPage({ people: [scheduledPerson(patch)] });
    network.on(PREVIEW, () => ({
      status: 422,
      body: problemBody(422, { invalidParams: [field] }),
    }));
    const panel = await choose("Omar Nabil");
    await chooseShift(panel, /Night/);
    // Someone hired later opens on their hire date, so "Today" is asked for on purpose.
    if ("hireDate" in patch) press("Today", panel);
    if (field === "endsOn") {
      press("Only for a while", panel);
      await pickDate("From date", 1, /^Sunday,? 3 January 2027$/);
      await pickDate("To date", 0, /^Saturday,? 9 January 2027$/);
    }

    expect(await within(panel).findByRole("alert")).toHaveTextContent(message);
    expect(within(panel).getByRole("radio", { name: /Night/ })).toBeChecked();
    expect(saveButton()).toBeDisabled();
    expect(document.body).not.toHaveTextContent("internal-detail-canary");
  });

  /**
   * @given A first or a last day that would give them overlapping work.
   * @when The preview refuses it.
   * @then That day's field says it would overlap, and nothing can be saved.
   */
  it.each(["startsOn", "endsOn"])("says at %s that the work would overlap", async (field) => {
    const { network } = renderPage();
    network.on(PREVIEW, () => ({
      status: 422,
      body: problemBody(422, { invalidParams: [field], code: "WORK_PERIODS_CLASH" }),
    }));
    const panel = await choose("Omar Nabil");
    await chooseShift(panel, /Night/);
    if (field === "endsOn") {
      press("Only for a while", panel);
      await pickDate("From date", 1, /^Sunday,? 3 January 2027$/);
      await pickDate("To date", 0, /^Saturday,? 9 January 2027$/);
    }

    expect(await within(panel).findByRole("alert")).toHaveTextContent(
      "This would overlap other work they have.",
    );
    expect(saveButton()).toBeDisabled();
  });

  /**
   * @given Someone listed under "No schedule".
   * @when They are assigned a Shift and so leave that list.
   * @then The message saying so takes the focus.
   */
  it("moves focus to the message when the person leaves the list", async () => {
    const { network } = renderPage({ search: "?only=no-schedule", people: [unscheduledPerson()] });
    const panel = await choose("Mona Hassan");
    await chooseShift(panel, /Night/);
    await waitFor(() => expect(saveButton()).toBeEnabled(), later);
    network.on(PEOPLE, () => ({ status: 200, body: peopleSchedulesBody([]) }));
    fireEvent.click(saveButton());

    const message = await screen.findByText("Mona Hassan is assigned Night from 29 Dec 2026.");
    await waitFor(() => expect(message).toHaveFocus());
  });

  /**
   * @given A date still to be chosen.
   * @when "On a date" is picked.
   * @then Save is not possible and says what is missing.
   */
  it("says which part is missing", async () => {
    renderPage();
    const panel = await choose("Omar Nabil");
    await chooseShift(panel, /Night/);
    press("On a date", panel);

    expect(panel).toHaveTextContent("Choose a date.");
    expect(saveButton()).toBeDisabled();
  });

  /**
   * @given A Shift deleted since the list of Shifts was read.
   * @when Saving finds it gone.
   * @then The Shift field says so and the chosen dates stay.
   */
  it("marks a Shift that is no longer there", async () => {
    const { network } = renderPage();
    const panel = await choose("Omar Nabil");
    await chooseShift(panel, /Night/);
    await waitFor(() => expect(saveButton()).toBeEnabled(), later);
    network.on(ASSIGN, () => ({ status: 404, body: problemBody(404) }));
    network.on("GET /api/v1/company/shifts", () => ({
      status: 200,
      body: { items: [twoShifts[0]] },
    }));
    fireEvent.click(saveButton());

    expect(await within(panel).findByRole("alert")).toHaveTextContent(
      "This Shift is no longer available. Choose another.",
    );
    expect(saveButton()).toBeDisabled();
  });

  /**
   * @given A Shift Planner, who may assign and may not read the access policy.
   * @when They assign a Shift, and then the server refuses to preview the next as read-only.
   * @then The first is saved; after the refusal the notice says why and nothing more is sent.
   */
  it("lets a Shift Planner assign, the server deciding", async () => {
    const { network } = renderPage({
      permissions: [
        "users:read",
        "companies:read",
        "company-branches:read",
        "company-departments:read",
        "company-jobs:read",
        "company-levels:read",
        "company-shifts:read",
        "company-shifts:assign",
      ],
    });
    const panel = await choose("Omar Nabil");
    await chooseShift(panel, /Night/);
    await waitFor(() => expect(saveButton()).toBeEnabled(), later);
    fireEvent.click(saveButton());
    await waitFor(() => expect(screen.queryByRole("complementary")).not.toBeInTheDocument());
    expect(network.count(ASSIGN)).toBe(1);

    // The preview has the save's guard, so it is what gets refused first.
    network.on(PREVIEW, () => ({
      status: 403,
      body: problemBody(403, { code: "COMPANY_ACCESS_DENIED", mode: "READ_ONLY" }),
    }));
    const previews = network.count(PREVIEW);
    const next = await choose("Mona Hassan");
    await chooseShift(next, /Night/);

    expect(await screen.findByText("Your company workspace is read-only")).toBeInTheDocument();
    await act(() => new Promise((done) => setTimeout(done, 300)));
    expect(network.count(PREVIEW)).toBe(previews + 1);
    expect(screen.queryByRole("button", { name: "Assign Shift" })).not.toBeInTheDocument();
    expect(screen.queryByText("Could not check this change. Try again.")).not.toBeInTheDocument();
    expect(network.count("GET /api/v1/company/access-policy")).toBe(0);
  });

  /**
   * @given A save that a failing server leaves unconfirmed.
   * @when It is pressed again.
   * @then It says it could not be confirmed, the choice was kept and it is sent again.
   */
  it("keeps the form when saving fails", async () => {
    const { network } = renderPage();
    network.on(ASSIGN, () => ({ status: 500, body: problemBody(500) }));
    const panel = await choose("Omar Nabil");
    await chooseShift(panel, /Night/);
    await waitFor(() => expect(saveButton()).toBeEnabled(), later);
    fireEvent.click(saveButton());

    expect(await within(panel).findByRole("alert")).toHaveTextContent(
      "We could not confirm that this was saved.",
    );
    expect(within(panel).getByRole("radio", { name: /Night/ })).toBeChecked();
    fireEvent.click(saveButton());
    await waitFor(() => expect(network.count(ASSIGN)).toBe(2));
  });

  /**
   * @given A form ready to save.
   * @when Save is pressed twice at once.
   * @then It is sent once, and nobody else can be chosen meanwhile.
   */
  it("sends a double press once", async () => {
    const { network } = renderPage();
    network.on(ASSIGN, () => new Promise(() => {}));
    const panel = await choose("Omar Nabil");
    await chooseShift(panel, /Night/);
    await waitFor(() => expect(saveButton()).toBeEnabled(), later);
    const save = saveButton();
    act(() => {
      save.click();
      save.click();
    });

    await waitFor(() => expect(network.count(ASSIGN)).toBe(1));
    await choose("Mona Hassan");
    expect(screen.getByRole("complementary")).toHaveTextContent("Omar Nabil");
    expect(screen.getByRole("button", { name: "Close" })).toBeDisabled();
  });

  /**
   * @given A changed form.
   * @when Another person is chosen.
   * @then It asks first; keeping stays, discarding moves on with an empty form.
   */
  it("asks before a changed form is lost to another person", async () => {
    renderPage();
    const panel = await choose("Omar Nabil");
    await chooseShift(panel, /Night/);
    await choose("Mona Hassan");

    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveTextContent("Discard this change?");
    press("Keep editing", dialog);
    expect(screen.getByRole("complementary")).toHaveTextContent("Omar Nabil");

    await choose("Mona Hassan");
    press("Discard", screen.getByRole("dialog"));
    const next = screen.getByRole("complementary");
    expect(within(next).getByRole("heading")).toHaveTextContent("Mona Hassan");
    expect(await within(next).findByRole("radio", { name: /Night/ })).not.toBeChecked();
  });

  /**
   * @given A changed form.
   * @when It is closed with Escape.
   * @then It asks first, and discarding returns focus to the person.
   */
  it("asks before closing a changed form", async () => {
    renderPage();
    const panel = await choose("Omar Nabil");
    await chooseShift(panel, /Night/);
    fireEvent.keyDown(panel, { key: "Escape" });

    press("Discard", screen.getByRole("dialog"));
    expect(screen.queryByRole("complementary")).not.toBeInTheDocument();
    await waitFor(() =>
      expect(document.activeElement).toHaveAccessibleName("Assign Shift to Omar Nabil"),
    );
  });

  /**
   * @given A changed form.
   * @when The reader filters the list, then leaves the page.
   * @then Filtering keeps the form; leaving asks first.
   */
  it("asks before the page is left, not before it is filtered", async () => {
    const { router } = renderPage();
    const panel = await choose("Omar Nabil");
    await chooseShift(panel, /Night/);
    fireEvent.click(screen.getByRole("button", { name: "No schedule (1)" }));
    await waitFor(() => expect(router.state.location.search).toEqual({ only: "no-schedule" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(within(panel).getByRole("radio", { name: /Night/ })).toBeChecked();

    act(() => void router.navigate({ to: "/company/dashboard" }));
    const dialog = await screen.findByRole("dialog");
    expect(dialog).toHaveTextContent("Leave without saving?");
    press("Leave", dialog);
    expect(await screen.findByRole("heading", { name: "Elsewhere" })).toBeVisible();
  });
});

/** Chooses Early for the days from 3 January, over the given periods of the preview. */
async function chooseEarly(periods: SchedulePeriod[], lastDay?: RegExp) {
  const { network } = renderPage({
    shifts: [...twoShifts, shift(shiftIds.early, "Early", "مبكرة")],
  });
  network.on(PREVIEW, () => ({ status: 200, body: assignmentPreviewBody({ periods }) }));
  const panel = await choose("Omar Nabil");
  await chooseShift(panel, /Early/);
  press(lastDay ? "Only for a while" : "On a date", panel);
  await pickDate("From date", 1, /^Sunday,? 3 January 2027$/);
  if (lastDay) await pickDate("To date", 0, lastDay);
  return { network, panel };
}

const lines = () =>
  within(happens())
    .getAllByRole("paragraph")
    .map((line) => line.textContent);

describe("What will happen", () => {
  /**
   * @given Office now, Night planned from 10 January and Early asked for 3 to 9 January.
   * @when The preview is read.
   * @then Night, which never ran, is said to take over as planned rather than to resume.
   */
  it("does not say a planned Shift resumes", async () => {
    await chooseEarly(
      [
        period("office", "2026-12-29", "2027-01-02"),
        period("early", "2027-01-03", "2027-01-09", null),
        period("night", "2027-01-10"),
      ],
      /^Saturday,? 9 January 2027$/,
    );

    await says("Night takes over");
    expect(lines()).toEqual([
      "Omar Nabil works Early from 3 Jan 2027 to 9 Jan 2027.",
      "Night takes over on 10 Jan 2027, as already planned.",
      "Omar Nabil and their Manager will be notified in the portal.",
    ]);
  });

  /**
   * @given Early asked for 3 to 31 January, with Night already planned for 10 to 16 January.
   * @when The preview is read.
   * @then The takeover, the return of Early and what follows the last day are each said.
   */
  it("says the takeover, the return and what follows", async () => {
    await chooseEarly(
      [
        period("office", "2026-12-29", "2027-01-02"),
        period("early", "2027-01-03", "2027-01-09", null),
        period("night", "2027-01-10", "2027-01-16"),
        period("early", "2027-01-17", "2027-01-31", null),
        period("office", "2027-02-01"),
      ],
      /^Sunday,? 31 January 2027$/,
    );

    await says("Night takes over");
    expect(lines().slice(0, -1)).toEqual([
      "Omar Nabil works Early from 3 Jan 2027 to 31 Jan 2027.",
      "Night takes over on 10 Jan 2027, as already planned.",
      "Early returns on 17 Jan 2027.",
      "Office resumes 1 Feb 2027.",
    ]);
  });

  /**
   * @given A planned Shift that starts inside the dates and has no last day.
   * @when The preview is read.
   * @then It is also said to continue after the last day.
   */
  it("says a takeover that outlasts the last day", async () => {
    await chooseEarly(
      [
        period("office", "2026-12-29", "2027-01-02"),
        period("early", "2027-01-03", "2027-01-04", null),
        period("night", "2027-01-05"),
      ],
      /^Saturday,? 9 January 2027$/,
    );

    await says("Night takes over");
    expect(lines().slice(1, -1)).toEqual([
      "Night takes over on 5 Jan 2027, as already planned.",
      "After 9 Jan 2027, Night continues.",
    ]);
  });

  /**
   * @given Nothing before or after a temporary Shift.
   * @when The preview is read.
   * @then It says there is no schedule afterwards.
   */
  it("says when there is no schedule afterwards", async () => {
    await chooseEarly(
      [period("early", "2027-01-03", "2027-01-09", null), period(null, "2027-01-10")],
      /^Saturday,? 9 January 2027$/,
    );

    await says("After 9 Jan 2027 there is no schedule.");
  });

  /**
   * @given A Shift already set to start on the chosen day.
   * @when The preview is read.
   * @then It says that one is replaced.
   */
  it("says what is replaced", async () => {
    const { network } = renderPage();
    network.on(PREVIEW, () => ({
      status: 200,
      body: assignmentPreviewBody({
        replacedPublicIds: ["0e555555-5555-4555-8555-555555555551"],
      }),
    }));
    await chooseShift(await choose("Omar Nabil"), /Night/);

    await says("This replaces the Shift already set to start that day.");
  });

  /**
   * @given The Shift already assigned from that day.
   * @when The preview is read.
   * @then Save is not possible and the line says why.
   */
  it("does not save what changes nothing", async () => {
    const { network } = renderPage();
    network.on(PREVIEW, () => ({
      status: 200,
      body: assignmentPreviewBody({
        periods: [period("office", "2026-12-29")],
        notified: { employee: false, manager: false },
      }),
    }));
    await chooseShift(await choose("Omar Nabil"), /Office/);

    await says("Omar Nabil already has Office. Nothing changes.");
    expect(saveButton()).toBeDisabled();
  });

  /**
   * @given Each answer about who is told.
   * @when The preview is read.
   * @then Only those are named.
   */
  it.each([
    [false, true, "The Manager of Omar Nabil will be notified in the portal."],
    [false, false, "Nobody will be notified."],
  ])(
    "says who is told when the employee is %p and the Manager %p",
    async (employee, manager, line) => {
      const { network } = renderPage();
      network.on(PREVIEW, () => ({
        status: 200,
        body: assignmentPreviewBody({ notified: { employee, manager } }),
      }));
      await chooseShift(await choose("Omar Nabil"), /Night/);

      await says(line);
    },
  );

  /**
   * @given A Rotation, for someone not on it and for someone already on it.
   * @when The preview is read.
   * @then It says which day is Day 1, and that the cycle starts again for who is on it.
   */
  it.each([
    ["office", "Day 1 of the Rotation is 29 Dec 2026."],
    ["night", "Omar Nabil is already on this Rotation. It starts again: Day 1 is 29 Dec 2026."],
  ] as const)("says Day 1 of a Rotation to someone on %s", async (on, line) => {
    renderPage({
      people: [scheduledPerson({ current: period(on, "2026-12-01") })],
      shifts: [{ ...shift(shiftIds.night, "Night", "ليلية"), repeats: "rotation" }],
    });
    await chooseShift(await choose("Omar Nabil"), /Night/);

    await says(line);
  });
});

describe("Days, refusals and messages", () => {
  /**
   * @given Someone hired later, with a Shift waiting for them.
   * @when The list is shown and they are chosen.
   * @then It says when they start and with what, and the form opens on that day, unchanged.
   */
  it("starts someone hired later on their hire date", async () => {
    const { network } = renderPage({
      people: [
        scheduledPerson({
          hireDate: "2027-02-01",
          noSchedule: true,
          current: null,
          next: period("office", "2027-02-01"),
        }),
      ],
    });

    const rows = await screen.findAllByRole("row");
    expect(rows[1]).toHaveTextContent("Starts work 1 Feb 2027");
    expect(rows[1]).toHaveTextContent("Office");
    expect(rows[1]).not.toHaveTextContent("No schedule");
    const panel = await choose("Omar Nabil");
    expect(within(panel).getByRole("button", { name: "On a date" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    press("Close");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    await chooseShift(await choose("Omar Nabil"), /Night/);
    await waitFor(() =>
      expect(sent(network, PREVIEW)).toMatchObject({ body: { startsOn: "2027-02-01" } }),
    );
  });

  /**
   * @given Someone whose day is already tomorrow.
   * @when A Shift is chosen for today.
   * @then Their own day is sent, not the Company's.
   */
  it("uses the person's own day", async () => {
    const { network } = renderPage({ people: [scheduledPerson({ today: "2026-12-30" })] });
    await chooseShift(await choose("Omar Nabil"), /Night/);

    await waitFor(() =>
      expect(sent(network, PREVIEW)).toMatchObject({ body: { startsOn: "2026-12-30" } }),
    );
    expect(askedPeople(network)).toMatchObject({ query: { from: "2026-12-29" } });
  });

  /**
   * @given A Day Change today.
   * @when The list is shown and the person chosen.
   * @then Both say the day was changed and what it is.
   */
  it("marks a day changed for today", async () => {
    renderPage({
      people: [
        scheduledPerson({
          dayChanges: [
            {
              publicId: "0f777777-7777-4777-8777-777777777777",
              date: "2026-12-29",
              day: { kind: "off" },
              state: "ACTIVE",
              cancelledAt: null,
            },
          ],
        }),
      ],
    });

    const rows = await screen.findAllByRole("row");
    expect(rows[1]).toHaveTextContent("Changed for this day: Off");
    expect(await choose("Omar Nabil")).toHaveTextContent("Changed for this day: Off");
  });

  /**
   * @given Someone on a Shift.
   * @when They are chosen.
   * @then The panel says what they work now.
   */
  it("says in the panel what the person works now", async () => {
    renderPage();

    expect(await choose("Omar Nabil")).toHaveTextContent("Now: Office");
  });

  /**
   * @given A first day refused because the person's day has turned.
   * @when Their day is read again.
   * @then The form moves to their new today and can be saved.
   */
  it("reads the person's day again after a refused first day", async () => {
    const { network } = renderPage();
    network.on(PREVIEW, (input) => {
      const { startsOn } = (input as { body: { startsOn: string } }).body;
      if (startsOn !== "2026-12-29") return { status: 200, body: assignmentPreviewBody() };
      network.on(PEOPLE, () => ({
        status: 200,
        body: peopleSchedulesBody([scheduledPerson({ today: "2026-12-30" })]),
      }));
      return { status: 422, body: problemBody(422, { invalidParams: ["startsOn"] }) };
    });
    await chooseShift(await choose("Omar Nabil"), /Night/);

    await waitFor(() => expect(saveButton()).toBeEnabled(), later);
    expect(sent(network, PREVIEW)).toMatchObject({ body: { startsOn: "2026-12-30" } });
  });

  /**
   * @given A refused first day of someone who is no longer listed when read again.
   * @when The refusal is said.
   * @then It says they have left the Company.
   */
  it("says someone has left only once that is known", async () => {
    const { network } = renderPage();
    network.on(PREVIEW, () => {
      network.on(PEOPLE, () => ({ status: 200, body: peopleSchedulesBody([]) }));
      return { status: 422, body: problemBody(422, { invalidParams: ["startsOn"] }) };
    });
    const panel = await choose("Omar Nabil");
    await chooseShift(panel, /Night/);

    expect(await within(panel).findByRole("alert")).toHaveTextContent(
      "This person has left the Company.",
    );
  });

  /**
   * @given A save refused because their Shifts changed meanwhile.
   * @when The change has been previewed again.
   * @then It says so and saving is possible.
   */
  it("previews again after a conflict", async () => {
    const { network } = renderPage();
    const panel = await choose("Omar Nabil");
    await chooseShift(panel, /Night/);
    await waitFor(() => expect(saveButton()).toBeEnabled(), later);
    const previews = network.count(PREVIEW);
    network.on(ASSIGN, () => ({ status: 409, body: problemBody(409) }));
    fireEvent.click(saveButton());

    expect(await within(panel).findByRole("alert")).toHaveTextContent(
      "Their Shifts changed meanwhile.",
    );
    expect(network.count(PREVIEW)).toBeGreaterThan(previews);
    await waitFor(() => expect(saveButton()).toBeEnabled(), later);
    expect(happens()).toHaveTextContent("Omar Nabil works Night");
  });

  /**
   * @given A temporary assignment in the future.
   * @when It is saved.
   * @then The message says it is assigned for those days, and stays on screen below the list.
   */
  it("says what was saved where it is seen", async () => {
    const { panel } = await chooseEarly(
      [
        period("office", "2026-12-29", "2027-01-02"),
        period("early", "2027-01-03", "2027-01-09", null),
        period("office", "2027-01-10"),
      ],
      /^Saturday,? 9 January 2027$/,
    );
    await waitFor(() => expect(saveButton()).toBeEnabled(), later);
    fireEvent.click(within(panel).getByRole("button", { name: "Assign Shift" }));

    const message = await screen.findByText(
      "Omar Nabil is assigned Early from 3 Jan 2027 to 9 Jan 2027.",
    );
    expect(message).toHaveClass("sticky");
  });

  /**
   * @given Filters in the address that the reader may not see, or whose Branch is gone.
   * @when The list is shown.
   * @then They can still be cleared.
   */
  it.each([
    ["a filter they may not see", ["company-shifts:assign"]],
    ["a deleted Branch", all],
  ])("offers to clear %s", async (_case, permissions) => {
    const gone = "0c999999-3333-4333-8333-333333333333";
    const { router } = renderPage({ search: `?branch=${gone}`, permissions });

    fireEvent.click(await screen.findByRole("button", { name: "Clear filters" }));
    await waitFor(() => expect(router.state.location.search).toEqual({}));
  });
});

/** Answers every width query as a phone or a desktop would, until the test ends. */
function onPhone(narrow: boolean) {
  const { matchMedia } = window;
  onTestFinished(() => {
    window.matchMedia = matchMedia;
  });
  window.matchMedia = (query) =>
    Object.assign(new EventTarget(), { matches: narrow, media: query }) as MediaQueryList;
}

describe("Finding the way in", () => {
  /**
   * @given The list of people.
   * @when It is read.
   * @then Each row offers the assignment in words, as its only tab stop, and the name is not one.
   */
  it("offers the assignment in words on each row", async () => {
    renderPage();

    const [, row] = await screen.findAllByRole("row");
    const buttons = within(row as HTMLElement).getAllByRole("button");
    expect(buttons).toHaveLength(1);
    expect(buttons[0]).toHaveTextContent("Assign Shift");
    expect(buttons[0]).toHaveAccessibleName("Assign Shift to Omar Nabil");
  });

  /**
   * @given A row of the list.
   * @when Anywhere on it is clicked.
   * @then The person is chosen.
   */
  it("chooses a person from anywhere on the row", async () => {
    renderPage();

    const [, row] = await screen.findAllByRole("row");
    fireEvent.click(within(row as HTMLElement).getByText("Omar Nabil"));

    expect(screen.getByRole("complementary")).toHaveAccessibleName("Assign a Shift to Omar Nabil");
  });

  /**
   * @given A phone or a desktop.
   * @when Someone is chosen.
   * @then The page is out of reach only where the panel covers it.
   */
  it.each([
    [true, true],
    [false, false],
  ])("puts the covered list out of reach on a phone: %p", async (narrow, covered) => {
    onPhone(narrow);
    renderPage();
    await choose("Omar Nabil");

    const title = screen.getByRole("heading", { level: 1, hidden: true });
    expect(title.closest("[inert]") !== null).toBe(covered);
  });

  /**
   * @given Filters chosen in the address.
   * @when The Filters button of a phone is pressed.
   * @then It says how many are active and shows or hides them.
   */
  it("keeps the three filters behind one button on a phone", async () => {
    renderPage({ search: `?branch=${branchId}&shift=${shiftIds.night}&q=om` });

    const button = await screen.findByRole("button", { name: "Filters (2)" });
    expect(button).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(button);
    expect(button).toHaveAttribute("aria-expanded", "true");
  });

  /**
   * @given Someone on Office with no last day and nothing planned.
   * @when Office is chosen again, from today or for a while.
   * @then Nothing changes and Save is not possible.
   */
  it.each([undefined, /^Sunday,? 31 January 2027$/])(
    "does not assign the Shift already held, last day %p",
    async (lastDay) => {
      const { network } = renderPage();
      network.on(PREVIEW, () => ({
        status: 200,
        body: assignmentPreviewBody({
          periods: [
            period("office", "2025-01-05", "2026-12-28"),
            period("office", "2026-12-29", null, null),
          ],
        }),
      }));
      const panel = await choose("Omar Nabil");
      await chooseShift(panel, /Office/);
      if (lastDay) {
        press("Only for a while", panel);
        await pickDate("From date", 1, /^Sunday,? 3 January 2027$/);
        await pickDate("To date", 0, lastDay);
      }

      await says("Omar Nabil already has Office. Nothing changes.");
      expect(saveButton()).toBeDisabled();
    },
  );

  /**
   * @given A gap after the last day, with a Shift planned after it.
   * @when The preview is read.
   * @then It says there is no schedule and when the next one starts.
   */
  it("says when the next Shift starts after a gap", async () => {
    await chooseEarly(
      [
        period("early", "2027-01-03", "2027-01-09", null),
        period(null, "2027-01-10", "2027-01-19"),
        period("night", "2027-01-20"),
      ],
      /^Saturday,? 9 January 2027$/,
    );

    await says("After 9 Jan 2027 there is no schedule.");
    expect(happens()).toHaveTextContent("Night takes over on 20 Jan 2027, as already planned.");
  });

  /**
   * @given A Rotation planned before the first day, or left before it.
   * @when The preview is read.
   * @then The cycle is said to start again only when the day before is on that Rotation.
   */
  it.each([
    [
      "night",
      "office",
      "Omar Nabil is already on this Rotation. It starts again: Day 1 is 3 Jan 2027.",
    ],
    ["office", "night", "Day 1 of the Rotation is 3 Jan 2027."],
  ] as const)(
    "reads the Rotation from the day before: %s then now %s",
    async (before, now, line) => {
      const { network } = renderPage({
        people: [scheduledPerson({ current: period(now, "2026-12-01", "2026-12-31") })],
        shifts: [{ ...shift(shiftIds.night, "Night", "ليلية"), repeats: "rotation" }],
      });
      network.on(PREVIEW, () => ({
        status: 200,
        body: assignmentPreviewBody({
          periods: [
            period(before, "2027-01-01", "2027-01-02"),
            period("night", "2027-01-03", null, null),
          ],
        }),
      }));
      const panel = await choose("Omar Nabil");
      await chooseShift(panel, /Night/);
      press("On a date", panel);
      await pickDate("From date", 1, /^Sunday,? 3 January 2027$/);

      await says(line);
    },
  );
});

describe("Keeping the page as it is", () => {
  /** Stands in for text selected by dragging, until the test ends. */
  function selectText() {
    const selection = window.getSelection();
    if (!selection) throw new Error("No selection to stand in for");
    Object.defineProperty(selection, "type", { value: "Range", configurable: true });
    onTestFinished(() => void Reflect.deleteProperty(selection, "type"));
  }

  /**
   * @given Text of a row selected by dragging over it.
   * @when The drag ends in a click on the row.
   * @then Nobody is chosen, while the row's button still chooses.
   */
  it("does not choose a person whose details are being copied", async () => {
    renderPage();
    const [, row] = await screen.findAllByRole("row");
    selectText();

    fireEvent.click(within(row as HTMLElement).getByText("Omar Nabil"));
    expect(screen.queryByRole("complementary")).not.toBeInTheDocument();

    fireEvent.click(within(row as HTMLElement).getByRole("button"));
    expect(screen.getByRole("complementary")).toHaveAccessibleName("Assign a Shift to Omar Nabil");
  });

  /**
   * @given The panel open beside the list, with the focus in the list.
   * @when The window narrows so that the panel covers the page.
   * @then The focus moves into the panel.
   */
  it("keeps the focus reachable when the window narrows", async () => {
    const media = new EventTarget();
    let narrow = false;
    const { matchMedia } = window;
    onTestFinished(() => {
      window.matchMedia = matchMedia;
    });
    window.matchMedia = () =>
      Object.defineProperty(media, "matches", {
        get: () => narrow,
        configurable: true,
      }) as MediaQueryList;
    renderPage();
    const panel = await choose("Omar Nabil");
    screen.getByRole("searchbox").focus();

    narrow = true;
    act(() => void media.dispatchEvent(new Event("change")));

    expect(panel.contains(document.activeElement)).toBe(true);
  });
});

describe("What the reader may do", () => {
  /**
   * @given A reader of the access policy whose read of it fails.
   * @when Someone is chosen.
   * @then It says access could not be confirmed, not that changes are turned off.
   */
  it("says when access cannot be confirmed", async () => {
    const { network } = renderPage();
    network.on("GET /api/v1/company/access-policy", () => ({
      status: 500,
      body: problemBody(500),
    }));
    const panel = await choose("Omar Nabil");

    await waitFor(() =>
      expect(panel).toHaveTextContent("your workspace access could not be confirmed"),
    );
    expect(panel).not.toHaveTextContent("turned off");
  });

  /**
   * @given The access mode still being read.
   * @when Someone is chosen.
   * @then The panel waits, claiming nothing.
   */
  it("waits while access is being read", async () => {
    const { network } = renderPage();
    network.on("GET /api/v1/company/access-policy", () => new Promise(() => {}));
    const panel = await choose("Omar Nabil");

    expect(within(panel).getByRole("status", { name: "Loading" })).toBeInTheDocument();
    expect(panel).not.toHaveTextContent("turned off");
    expect(panel).not.toHaveTextContent("could not be confirmed");
  });

  /**
   * @given A reader who may assign but not view Shifts, Branches or Departments.
   * @when Someone is chosen.
   * @then Those filters are absent and the panel explains instead of showing an empty form.
   */
  it("explains when Shifts cannot be viewed", async () => {
    const { network } = renderPage({ permissions: ["company-shifts:assign"] });
    const panel = await choose("Omar Nabil");

    expect(panel).toHaveTextContent("You need access to view Shifts before you can assign one.");
    expect(screen.queryByRole("button", { name: "Assign Shift" })).not.toBeInTheDocument();
    for (const name of ["Branch", "Department", "Shift"])
      expect(screen.queryByRole("combobox", { name })).not.toBeInTheDocument();
    expect(network.count("GET /api/v1/company/shifts")).toBe(0);
  });

  /**
   * @given A Company whose changes are turned off.
   * @when Someone is chosen.
   * @then The panel says why, and nothing is asked or sent.
   */
  it("explains when changes are turned off", async () => {
    const { network } = renderPage({ mode: "READ_ONLY" });
    const panel = await choose("Omar Nabil");

    await waitFor(() => expect(panel).toHaveTextContent("Changes are turned off right now"));
    expect(screen.queryByRole("button", { name: "Assign Shift" })).not.toBeInTheDocument();
    expect(network.count(PREVIEW)).toBe(0);
  });
});

describe("When access changes under an open form", () => {
  /**
   * @given A Shift chosen, and changes then turned off.
   * @when The answers on screen are read again.
   * @then The panel says why and no preview is sent.
   */
  it("sends no preview once changes are turned off", async () => {
    const rendered = renderPage();
    const { network, queries } = rendered;
    const panel = await choose("Omar Nabil");
    await chooseShift(panel, /Night/);
    await waitFor(() => expect(saveButton()).toBeEnabled(), later);

    await turnChangesOff(rendered);
    await waitFor(() => expect(panel).toHaveTextContent("Changes are turned off right now"));
    const previews = network.count(PREVIEW);
    await act(() => queries.invalidateQueries());

    expect(network.count(PREVIEW)).toBe(previews);
  });
});

describe("Overlapping work", () => {
  const sentence =
    "Omar Nabil can't start at 05:00 on Tuesday 5 Jan 2027. " +
    "Their work from Monday ends at 06:00 that day.";
  /** A period of this year, from a day and time to a day and time of December. */
  const december = (from: number, start: string, to: number, end: string) => ({
    start: { date: `2026-12-${from}`, time: start },
    end: { date: `2026-12-${to}`, time: end },
  });
  const night = december(28, "22:00", 29, "06:00");
  const early = december(29, "05:00", 29, "13:00");
  const overlapping = (changed: "earlier" | "later" | "both", later = early) => ({
    ...clash(changed),
    earlier: night,
    later,
  });
  const refusing =
    (field: string, total = 1) =>
    () => ({
      status: 422 as const,
      body: problemBody(422, clashProblem([field], total)),
    });
  /** Refuses a start today and takes any later one. */
  const takesTomorrow = (input: unknown) =>
    (input as { body: { startsOn: string } }).body.startsOn === "2026-12-29"
      ? refusing("startsOn")()
      : { status: 200 as const, body: assignmentPreviewBody() };

  async function refused(preview: Parameters<ReturnType<typeof renderPage>["network"]["on"]>[1]) {
    const rendered = renderPage();
    rendered.network.on(PREVIEW, preview);
    const panel = await choose("Omar Nabil");
    await chooseShift(panel, /Night/);
    return { ...rendered, panel };
  }

  /**
   * @given A Shift whose first day would start while other work is still going on.
   * @when The preview refuses it, with three more days like it.
   * @then One sentence names the person and both periods, says when work could start, and counts
   *   the rest; nothing can be saved.
   */
  it("explains the overlap in words", async () => {
    const { panel } = await refused(refusing("startsOn", 4));

    const alert = await within(panel).findByRole("alert");
    expect(alert).toHaveTextContent(sentence);
    expect(alert).toHaveTextContent("It also overlaps on 3 more days.");
    expect(alert).toHaveTextContent(
      "Choose another Shift or another day, or close without saving.",
    );
    expect(document.body).not.toHaveTextContent("internal-detail-canary");
    expect(document.body).not.toHaveTextContent("WORK_PERIODS");
    expect(saveButton()).toBeDisabled();
  });

  /**
   * @given A first day refused for overlapping, while the server takes the day after.
   * @when The offered button is pressed.
   * @then The first day is that one, and the Shift can be saved.
   */
  it("offers to start the day after when its preview says that works", async () => {
    const { panel, network } = await refused(takesTomorrow);

    fireEvent.click(
      await within(panel).findByRole("button", { name: "Start on Wednesday 30 Dec instead" }),
    );

    expect(within(panel).getByRole("button", { name: "From date" })).toHaveFocus();
    await waitFor(() => expect(saveButton()).toBeEnabled(), later);
    expect(within(panel).queryByRole("alert")).not.toBeInTheDocument();
    expect(sent(network, PREVIEW)).toMatchObject({ body: { startsOn: "2026-12-30" } });
  });

  /**
   * @given Overlaps of this year: each side changed, both, and one period inside the other.
   * @when The preview refuses them.
   * @then Each is said in short sentences without the year.
   */
  it.each([
    [
      "the earlier period cannot run so long",
      overlapping("earlier"),
      "Omar Nabil can't work until 06:00 on Tuesday 29 Dec. Their next work starts at 05:00 that day.",
    ],
    [
      "both periods changed",
      overlapping("both"),
      "These two would overlap for Omar Nabil: Monday 28 Dec, 22:00 to 06:00 the next day, " +
        "and Tuesday 29 Dec, 05:00 to 13:00.",
    ],
    [
      "the later work lies inside the earlier",
      overlapping("later", december(29, "01:00", 29, "03:00")),
      "Omar Nabil can't start at 01:00 on Tuesday 29 Dec. Their work from Monday ends at 06:00 that day.",
    ],
  ])("says that %s", async (_, found, said) => {
    const { panel } = await refused(() => ({
      status: 422,
      body: problemBody(422, { ...clashProblem(["startsOn"]), clashes: [found] }),
    }));

    expect(await within(panel).findByRole("alert")).toHaveTextContent(said);
  });

  /** Refuses a span that starts on 3 January and takes any later start. */
  const takesMonday = (input: unknown) =>
    (input as { body: { startsOn: string } }).body.startsOn === "2027-01-03"
      ? refusing("startsOn")()
      : { status: 200 as const, body: assignmentPreviewBody() };

  async function spanRefused(to: RegExp) {
    const rendered = await refused(takesMonday);
    press("Only for a while", rendered.panel);
    await pickDate("From date", 1, /^Sunday,? 3 January 2027$/);
    await pickDate("To date", 0, to);
    await within(rendered.panel).findByRole("alert", undefined, later);
    return rendered;
  }

  /**
   * @given A span refused on its first day, while the server takes the day after.
   * @when The offered day is taken.
   * @then The last day stays as chosen.
   */
  it("keeps the last day of a span", async () => {
    const { panel, network } = await spanRefused(/^Saturday,? 9 January 2027$/);

    fireEvent.click(
      await within(panel).findByRole(
        "button",
        { name: "Start on Monday 4 Jan 2027 instead" },
        later,
      ),
    );

    await waitFor(() => expect(saveButton()).toBeEnabled(), later);
    expect(sent(network, PREVIEW)).toMatchObject({
      body: { startsOn: "2027-01-04", endsOn: "2027-01-09" },
    });
  });

  /**
   * @given A span of one day, refused.
   * @when The refusal is said.
   * @then No later start is offered or asked about.
   */
  it("offers no start after the last day", async () => {
    const { panel, network } = await spanRefused(/^Sunday,? 3 January 2027$/);
    const asked = network.count(PREVIEW);

    await act(() => new Promise((done) => setTimeout(done, 50)));

    expect(network.count(PREVIEW)).toBe(asked);
    expect(within(panel).queryByRole("button", { name: /instead/ })).not.toBeInTheDocument();
  });

  /**
   * @given The day after already chosen as a date, and then "Today" again.
   * @when The offered button is pressed.
   * @then The date field takes the focus, though the date it holds is the same.
   */
  it("focuses the date it was already holding", async () => {
    const { panel } = await refused(takesTomorrow);
    press("On a date", panel);
    await pickDate("From date", 0, /^Wednesday,? 30 December 2026$/);
    press("Today", panel);

    fireEvent.click(await within(panel).findByRole("button", { name: /instead$/ }, later));

    expect(within(panel).getByRole("button", { name: "From date" })).toHaveFocus();
  });

  /**
   * @given A first day refused for overlapping, and the day after refused too.
   * @when The refusal is said.
   * @then No button is offered, after one extra request and no more.
   */
  it("offers no day that the server would refuse", async () => {
    const { panel, network } = await refused(refusing("startsOn"));

    await within(panel).findByRole("alert");
    await waitFor(() => expect(network.count(PREVIEW)).toBe(2), later);
    await act(() => new Promise((done) => setTimeout(done, 50)));
    expect(network.count(PREVIEW)).toBe(2);
    expect(within(panel).queryByRole("button", { name: /instead/ })).not.toBeInTheDocument();
  });

  /**
   * @given A reader in Arabic, and an overlap of this year with each side changed, or both.
   * @when The preview refuses it.
   * @then The whole sentence is the Arabic one.
   */
  it.each([
    [
      "later" as const,
      "لا يمكن أن يبدأ عمل Omar Nabil الساعة 05:00 يوم الثلاثاء، 29 ديسمبر. " +
        "عمل يوم الاثنين ينتهي الساعة 06:00 من اليوم نفسه.",
    ],
    [
      "earlier" as const,
      "لا يمكن أن يستمر عمل Omar Nabil حتى الساعة 06:00 يوم الثلاثاء، 29 ديسمبر. " +
        "العمل التالي يبدأ الساعة 05:00 من اليوم نفسه.",
    ],
    [
      "both" as const,
      "سيتداخل لدى Omar Nabil عمل يوم الاثنين، 28 ديسمبر، " +
        "من 22:00 إلى 06:00 في اليوم التالي، " +
        "وعمل يوم الثلاثاء، 29 ديسمبر، من 05:00 إلى 13:00.",
    ],
  ])("says in Arabic that the %s work changed", async (changed, said) => {
    usePreferencesStore.setState({ locale: "ar" });
    await i18next.changeLanguage("ar");
    const rendered = renderPage();
    rendered.network.on(PREVIEW, () => ({
      status: 422,
      body: problemBody(422, {
        ...clashProblem(["startsOn"]),
        clashes: [overlapping(changed)],
      }),
    }));
    const [button] = await screen.findAllByRole("button", { name: /Omar Nabil/ });
    fireEvent.click(button as HTMLElement);
    const panel = screen.getByRole("complementary");
    await chooseShift(panel, /ليلية/);

    expect(await within(panel).findByRole("alert")).toHaveTextContent(said);
  });

  /**
   * @given A reader in Arabic.
   * @when A start is refused for overlapping.
   * @then The explanation is in Arabic.
   */
  it("explains the overlap in Arabic", async () => {
    usePreferencesStore.setState({ locale: "ar" });
    await i18next.changeLanguage("ar");
    const rendered = renderPage();
    rendered.network.on(PREVIEW, refusing("startsOn", 3));
    const [button] = await screen.findAllByRole("button", { name: /Omar Nabil/ });
    fireEvent.click(button as HTMLElement);
    const panel = screen.getByRole("complementary");
    await chooseShift(panel, /ليلية/);

    const alert = await within(panel).findByRole("alert");
    expect(alert).toHaveTextContent("لا يمكن أن يبدأ عمل Omar Nabil الساعة 05:00");
    expect(alert).toHaveTextContent("ويحدث تداخل أيضًا في 2 من الأيام الأخرى.");
    expect(alert).not.toHaveTextContent("can't work");
  });
});

describe("In Arabic", () => {
  /**
   * @given A reader in Arabic.
   * @when They assign a Shift.
   * @then The page, the Shift's second name, the effect and who is told are in Arabic.
   */
  it("speaks Arabic", async () => {
    usePreferencesStore.setState({ locale: "ar" });
    await i18next.changeLanguage("ar");
    renderPage();

    expect(await screen.findByRole("heading", { level: 1 })).toHaveTextContent("توزيع الورديات");
    const [button] = await screen.findAllByRole("button", {
      name: "تعيين وردية لـ Omar Nabil",
    });
    fireEvent.click(button as HTMLElement);
    const panel = screen.getByRole("complementary");
    fireEvent.click(await within(panel).findByRole("radio", { name: /ليلية/ }));

    await waitFor(() => expect(panel).toHaveTextContent("وردية «ليلية» اعتبارًا من"), later);
    expect(panel).toHaveTextContent("سيصل إشعار في البوابة إلى Omar Nabil وإلى المدير المباشر.");
    expect(within(panel).getByRole("button", { name: "تعيين الوردية" })).toBeEnabled();
  });
});
