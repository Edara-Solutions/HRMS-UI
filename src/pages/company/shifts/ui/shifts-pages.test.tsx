import { afterEach, describe, expect, it } from "bun:test";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

import { useCompanySession } from "@/shared/auth";
import { usePreferencesStore } from "@/shared/config";
import { i18next } from "@/shared/i18n";

import { companySessionFixture } from "../../../../test/audience-fixtures";
import { accessPolicyBody } from "../../../../test/company-organization-fixtures";
import { problemBody } from "../../../../test/operation-fakes";
import { operationNetwork } from "../../../../test/operation-request-mock";
import { NewShiftPage } from "./new-shift-page";
import { ShiftPage } from "./shift-page";
import { ShiftsPage } from "./shifts-page";

// The router restores scroll on navigation, which jsdom cannot do.
window.scrollTo = () => {};

const at = "2026-04-01T00:00:00.000Z";
const normal = { kind: "onsite" as const, periods: [{ start: "09:00", end: "17:00" }] };
const off = { kind: "off" as const };
const office = {
  publicId: "a0d67fb0-9562-4d94-a6d4-dce8e3ac17b6",
  name: "Office",
  repeats: "week" as "week" | "rotation",
  days: [normal, normal, normal, normal, normal, off, off],
  worksOnHolidays: false,
  startsOn: "2026-04-01",
  nextChangeOn: null,
  createdAt: at,
  updatedAt: at,
};

const all = [
  "company-access-policies:read",
  "company-shifts:read",
  "company-shifts:create",
  "company-shifts:update",
  "company-shifts:delete",
];

interface Setup {
  path?: string;
  items?: (typeof office)[];
  permissions?: string[];
  /** Keeps what was read until something invalidates it, as a fresh cache does in the app. */
  staleTime?: number;
}

function renderShifts({
  path = "/company/shifts",
  items = [office],
  permissions = all,
  staleTime = 0,
}: Setup = {}) {
  operationNetwork.install();
  const network = operationNetwork.current;
  network.on("GET /api/v1/company/shifts", () => ({ status: 200, body: { items } }));
  network.on("GET /api/v1/company/shifts/{shiftPublicId}", () => ({
    status: 200,
    body: items[0] ?? office,
  }));
  network.on("GET /api/v1/company/access-policy", () => ({
    status: 200,
    body: accessPolicyBody("NORMAL"),
  }));
  useCompanySession.getState().setSession(companySessionFixture({ permissions }));

  const root = createRootRoute();
  const page = (routePath: string, component: () => React.ReactNode) =>
    createRoute({ getParentRoute: () => root, path: routePath, component });
  function One() {
    return <ShiftPage publicId={office.publicId} />;
  }
  const router = createRouter({
    routeTree: root.addChildren([
      page("/company/shifts", ShiftsPage),
      page("/company/shifts/new", NewShiftPage),
      page("/company/shifts/$publicId", One),
    ]),
    history: createMemoryHistory({ initialEntries: [path] }),
  });
  const queries = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime } } });
  render(
    <QueryClientProvider client={queries}>
      <RouterProvider router={router as never} />
    </QueryClientProvider>,
  );
  return { network, router };
}

async function openNew() {
  const app = renderShifts({ path: "/company/shifts/new", items: [] });
  const save = await screen.findByRole("button", { name: "Save shift" });
  await waitFor(() => expect(save).toBeEnabled());
  return { ...app, save, name: screen.getByLabelText("Shift name") };
}

const row = (day: string) => screen.getByRole("listitem", { name: day });

function typeTime(label: string, value: string) {
  const box = screen.getByRole("combobox", { name: label });
  fireEvent.change(box, { target: { value } });
  fireEvent.blur(box);
}

const click = (name: string, scope: HTMLElement = document.body) =>
  fireEvent.click(within(scope).getByRole("button", { name }));

afterEach(async () => {
  cleanup();
  useCompanySession.getState().clearSession();
  usePreferencesStore.setState({ locale: "en", clock: "24h" });
  await i18next.changeLanguage("en");
});

describe("Company Shifts list", () => {
  /**
   * @given A Company with one Shift.
   * @when The list is opened.
   * @then Its name, hours in words, weekly hours and holiday rule are shown.
   */
  it("describes each shift in words", async () => {
    renderShifts();

    expect(await screen.findAllByText("Office")).not.toHaveLength(0);
    expect(screen.getAllByText("Sunday to Thursday 09:00 to 17:00")).not.toHaveLength(0);
    expect(screen.getAllByText("40 hours a week")).not.toHaveLength(0);
    expect(screen.getAllByText("No")).not.toHaveLength(0);
  });

  /**
   * @given A Company with no Shift.
   * @when The list is opened.
   * @then It says so and how to start.
   */
  it("shows an empty state", async () => {
    renderShifts({ items: [] });

    expect(await screen.findByText("No shifts yet")).toBeVisible();
    expect(screen.getByText(/A normal week only needs a name/)).toBeVisible();
  });

  /**
   * @given A reader who may only read Shifts.
   * @when The list is opened.
   * @then There is nothing to add, rename or delete with.
   */
  it("offers only what the role allows", async () => {
    renderShifts({ permissions: ["company-access-policies:read", "company-shifts:read"] });

    await screen.findAllByText("Office");
    expect(screen.queryByRole("button", { name: "Add shift" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Rename Office" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Delete Office" })).not.toBeInTheDocument();
  });

  /**
   * @given A Shift in the list.
   * @when It is renamed.
   * @then Only the name is sent, and focus returns to that row's Rename button.
   */
  it("renames a shift", async () => {
    const { network } = renderShifts();
    network.on("PATCH /api/v1/company/shifts/{shiftPublicId}", (input) => {
      expect(input).toEqual({ params: { shiftPublicId: office.publicId }, body: { name: "Desk" } });
      return { status: 200, body: { ...office, name: "Desk" } };
    });

    const [rename] = await screen.findAllByRole("button", { name: "Rename Office" });
    await waitFor(() => expect(rename).toBeEnabled());
    rename?.focus();
    fireEvent.click(rename as HTMLElement);
    const dialog = screen.getByRole("dialog");
    fireEvent.change(within(dialog).getByLabelText("Shift name"), { target: { value: " Desk " } });
    click("Save name", dialog);

    expect(await screen.findByText("Shift renamed.")).toBeVisible();
    await waitFor(() => expect(rename).toHaveFocus());
  });

  /**
   * @given A rename to a name in use.
   * @when It is saved.
   * @then The typed name stays, is marked and takes focus.
   */
  it("keeps a refused rename for correction", async () => {
    const { network } = renderShifts();
    network.on("PATCH /api/v1/company/shifts/{shiftPublicId}", () => ({
      status: 409,
      body: problemBody(409),
    }));

    const [rename] = await screen.findAllByRole("button", { name: "Rename Office" });
    await waitFor(() => expect(rename).toBeEnabled());
    fireEvent.click(rename as HTMLElement);
    const dialog = screen.getByRole("dialog");
    const name = within(dialog).getByLabelText("Shift name");
    fireEvent.change(name, { target: { value: "Nights" } });
    click("Save name", dialog);

    expect(await within(dialog).findByText("A shift with this name already exists.")).toBeVisible();
    await waitFor(() => expect(name).toHaveFocus());
    expect(name).toHaveValue("Nights");
  });

  /**
   * @given A Shift in the list.
   * @when Its deletion is confirmed.
   * @then It is gone, the list says so and that message takes focus.
   */
  it("deletes a shift after asking", async () => {
    const items = [office];
    const { network } = renderShifts({ items });
    network.on("DELETE /api/v1/company/shifts/{shiftPublicId}", () => {
      items.length = 0;
      return { status: 204 };
    });

    const [remove] = await screen.findAllByRole("button", { name: "Delete Office" });
    await waitFor(() => expect(remove).toBeEnabled());
    remove?.focus();
    fireEvent.click(remove as HTMLElement);
    click("Delete", screen.getByRole("dialog"));

    expect(await screen.findByText("Shift deleted.")).toBeVisible();
    expect(await screen.findByText("No shifts yet")).toBeVisible();
    await waitFor(() => expect(screen.getByText("Shift deleted.")).toHaveFocus());
  });
});

describe("A new weekly Shift", () => {
  /**
   * @given The new Shift screen.
   * @when A name is typed and Enter is pressed.
   * @then A normal week is saved and its page opens.
   */
  it("saves a normal week from a name and Enter", async () => {
    const { network, router, name } = await openNew();
    network.on("POST /api/v1/company/shifts", (input) => {
      expect(input).toEqual({
        body: { name: "Office", days: office.days, worksOnHolidays: false },
      });
      return { status: 201, body: office };
    });
    expect(name).toHaveFocus();
    expect(screen.getByText("40 hours a week, 5 working days, 2 days off.")).toBeVisible();

    fireEvent.change(name, { target: { value: " Office " } });
    fireEvent.submit(screen.getByRole("form", { name: "New shift" }));

    await waitFor(() =>
      expect(router.state.location.pathname).toBe(`/company/shifts/${office.publicId}`),
    );
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  /**
   * @given A day given remote hours with a second period.
   * @when The usual hours and the working days change and the Shift is saved.
   * @then That day keeps its own hours and the others follow.
   */
  it("keeps a day's own hours when the usual hours change", async () => {
    const { network, save, name } = await openNew();
    let sent: unknown;
    network.on("POST /api/v1/company/shifts", (input) => {
      sent = input;
      return { status: 201, body: office };
    });

    click("Edit Monday", row("Monday"));
    click("Remote", row("Monday"));
    typeTime("Monday: start", "10:00");
    typeTime("Monday: end", "14:00");
    click("Second period", row("Monday"));
    click("Done with Monday", row("Monday"));
    typeTime("Usual hours: start", "08:00");
    click("Thursday");
    click("Saturday");
    fireEvent.click(screen.getByRole("checkbox", { name: "Works on holidays" }));
    fireEvent.change(name, { target: { value: "Office" } });
    fireEvent.click(save);

    const usual = { kind: "onsite", periods: [{ start: "08:00", end: "17:00" }] };
    await waitFor(() =>
      expect(sent).toEqual({
        body: {
          name: "Office",
          worksOnHolidays: true,
          days: [
            usual,
            {
              kind: "remote",
              periods: [
                { start: "10:00", end: "14:00" },
                { start: "18:00", end: "21:00" },
              ],
            },
            usual,
            usual,
            off,
            off,
            usual,
          ],
        },
      }),
    );
  });

  /**
   * @given A day with hours of its own.
   * @when It is told to use the usual hours.
   * @then It shows them again.
   */
  it("returns a day to the usual hours", async () => {
    await openNew();

    click("Edit Monday", row("Monday"));
    typeTime("Monday: end", "13:00");
    expect(within(row("Monday")).getByText("09:00 to 13:00")).toBeVisible();
    click("Use the usual hours", row("Monday"));

    expect(within(row("Monday")).getByText("09:00 to 17:00")).toBeVisible();
  });

  /**
   * @given The usual hours.
   * @when They end earlier than they start.
   * @then Each working day says it ends the next day.
   */
  it("says a night ends the next day", async () => {
    await openNew();

    typeTime("Usual hours: start", "22:00");
    typeTime("Usual hours: end", "06:00");

    expect(within(row("Sunday")).getByText("22:00 to 06:00, ends the next day")).toBeVisible();
  });

  /**
   * @given A second period starting inside the first.
   * @when The hours are typed and Save is pressed.
   * @then The problem is shown beside that day and nothing is sent.
   */
  it("shows a problem beside its day before saving", async () => {
    const { network, save, name } = await openNew();
    fireEvent.change(name, { target: { value: "Split" } });

    click("Edit Tuesday", row("Tuesday"));
    click("Second period", row("Tuesday"));
    typeTime("Tuesday: second start", "16:00");

    expect(
      within(row("Tuesday")).getByText("The second period starts before the first one ends."),
    ).toBeVisible();
    fireEvent.click(save);
    await waitFor(() =>
      expect(screen.getByText("The second period starts before the first one ends.")).toHaveFocus(),
    );
    expect(network.count("POST /api/v1/company/shifts")).toBe(0);
  });

  /**
   * @given A server refusal about one day.
   * @when The Shift is saved.
   * @then The refusal is shown beside that day.
   */
  it("shows the server's refusal beside its day", async () => {
    const { network, save, name } = await openNew();
    network.on("POST /api/v1/company/shifts", () => ({
      status: 422,
      body: problemBody(422, { invalidParams: ["days/2/periods/0"] }),
    }));

    fireEvent.change(name, { target: { value: "Office" } });
    fireEvent.click(save);

    expect(
      await within(row("Tuesday")).findByText("These hours were not accepted. Check them."),
    ).toBeVisible();
    expect(name).toHaveValue("Office");
  });

  /**
   * @given A name already in use.
   * @when The Shift is saved.
   * @then What was typed stays and the name takes focus.
   */
  it("keeps the typed week when the name is in use", async () => {
    const { network, save, name } = await openNew();
    network.on("POST /api/v1/company/shifts", () => ({ status: 409, body: problemBody(409) }));

    typeTime("Usual hours: end", "16:00");
    fireEvent.change(name, { target: { value: "Office" } });
    save.focus();
    fireEvent.click(save);

    expect(await screen.findByText("A shift with this name already exists.")).toBeVisible();
    await waitFor(() => expect(name).toHaveFocus());
    expect(name).toHaveValue("Office");
    expect(screen.getByRole("combobox", { name: "Usual hours: end" })).toHaveValue("16:00");
  });

  /**
   * @given A new Shift with a typed name.
   * @when The reader goes back to the list.
   * @then They are asked first, may stay, and may leave.
   */
  it("asks before leaving unsaved changes", async () => {
    const { router, name } = await openNew();
    fireEvent.change(name, { target: { value: "Half done" } });

    fireEvent.click(screen.getByRole("link", { name: "All shifts" }));
    click("Keep editing", await screen.findByRole("dialog"));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(router.state.location.pathname).toBe("/company/shifts/new");

    fireEvent.click(screen.getByRole("link", { name: "All shifts" }));
    click("Leave", await screen.findByRole("dialog"));
    await waitFor(() => expect(router.state.location.pathname).toBe("/company/shifts"));
  });
});

describe("One weekly Shift", () => {
  const path = `/company/shifts/${office.publicId}`;

  /**
   * @given A saved Shift.
   * @when It is opened.
   * @then Its week is shown and no hours can be changed.
   */
  it("shows the week read-only", async () => {
    renderShifts({ path });

    expect(await screen.findByRole("heading", { level: 1, name: "Office" })).toBeVisible();
    expect(within(row("Sunday")).getByText("09:00 to 17:00")).toBeVisible();
    expect(within(row("Friday")).getByText("Off")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Edit Sunday" })).not.toBeInTheDocument();
    expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
  });

  /**
   * @given A Shift page on the 24-hour clock.
   * @when The 12-hour clock is chosen.
   * @then Times read with AM and PM and the choice is remembered.
   */
  it("shows times on the chosen clock", async () => {
    renderShifts({ path });
    await screen.findByRole("heading", { level: 1, name: "Office" });

    click("12-hour");

    expect(within(row("Sunday")).getByText("9:00 AM to 5:00 PM")).toBeVisible();
    expect(usePreferencesStore.getState().clock).toBe("12h");
  });

  /**
   * @given A Shift page.
   * @when The Shift is deleted.
   * @then The list opens.
   */
  it("returns to the list once deleted", async () => {
    const { network, router } = renderShifts({ path });
    network.on("DELETE /api/v1/company/shifts/{shiftPublicId}", () => ({ status: 204 }));

    const remove = await screen.findByRole("button", { name: "Delete Office" });
    await waitFor(() => expect(remove).toBeEnabled());
    fireEvent.click(remove);
    click("Delete", screen.getByRole("dialog"));

    await waitFor(() => expect(router.state.location.pathname).toBe("/company/shifts"));
  });

  /**
   * @given An Arabic reader.
   * @when A Shift is opened.
   * @then Days and hours are in Arabic.
   */
  it("reads in Arabic", async () => {
    usePreferencesStore.setState({ locale: "ar" });
    await i18next.changeLanguage("ar");
    renderShifts({ path });
    await screen.findByRole("heading", { level: 1, name: "Office" });

    expect(within(row("الأحد")).getByText("09:00 إلى 17:00")).toBeVisible();
    expect(screen.getByText("40 ساعة في الأسبوع، 5 أيام عمل، يوما راحة.")).toBeVisible();
  });
});

const uncertain = () => ({ status: 500, body: problemBody(500) });
const notFound = () => ({ status: 404, body: problemBody(404) });
const usualBox = (end: "start" | "end") =>
  screen.getByRole("combobox", { name: `Usual hours: ${end}` });

describe("Saving a new weekly Shift", () => {
  /**
   * @given A save that the server carries out but answers with a failure.
   * @when The reader returns to the list.
   * @then The list is read again and shows the Shift.
   */
  it("refreshes the list after an uncertain save", async () => {
    const items: (typeof office)[] = [];
    const { network } = renderShifts({ items, staleTime: Number.POSITIVE_INFINITY });
    const add = await screen.findByRole("button", { name: "Add shift" });
    await waitFor(() => expect(add).toBeEnabled());
    fireEvent.click(add);
    const name = await screen.findByLabelText("Shift name");
    network.on("POST /api/v1/company/shifts", () => {
      items.push(office);
      return uncertain();
    });
    fireEvent.change(name, { target: { value: "Office" } });
    click("Save shift");

    const message = await screen.findByText(/It is not certain that this was saved/);
    await waitFor(() => expect(message).toHaveFocus());
    click("Cancel");
    click("Leave", await screen.findByRole("dialog"));

    expect(await screen.findAllByRole("link", { name: "Office" })).not.toHaveLength(0);
  });

  async function saveSlowly() {
    const app = await openNew();
    const reply = Promise.withResolvers<{ status: number; body: unknown }>();
    app.network.on("POST /api/v1/company/shifts", () => reply.promise);
    fireEvent.change(app.name, { target: { value: "Office" } });
    fireEvent.click(app.save);
    await waitFor(() => expect(app.name).toBeDisabled());
    return { ...app, reply };
  }

  async function askToLeave() {
    fireEvent.click(screen.getByRole("link", { name: "All shifts" }));
    const dialog = await screen.findByRole("dialog");
    expect(dialog).toHaveTextContent(
      "The shift is still being saved. If saving fails, what you typed is lost.",
    );
    return dialog;
  }

  /**
   * @given A save still on its way.
   * @when The form is looked at, then left anyway, and the save finishes.
   * @then Nothing could be edited, leaving was questioned and the reader is not moved back.
   */
  it("locks the form while saving and lets the reader leave", async () => {
    const { router, reply } = await saveSlowly();

    expect(usualBox("start")).toBeDisabled();
    expect(screen.getByRole("checkbox", { name: "Works on holidays" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Edit Monday" })).toBeDisabled();
    click("Leave", await askToLeave());
    await waitFor(() => expect(router.state.location.pathname).toBe("/company/shifts"));
    reply.resolve({ status: 201, body: office });
    await new Promise((resolve) => setTimeout(resolve, 20));

    expect(router.state.location.pathname).toBe("/company/shifts");
  });

  /**
   * @given The question about leaving, open over a running save.
   * @when The save succeeds.
   * @then The question closes and the saved Shift is shown, as after any save.
   */
  it("closes the leaving question when the save succeeds", async () => {
    const { router, reply } = await saveSlowly();
    await askToLeave();

    reply.resolve({ status: 201, body: office });

    await waitFor(() =>
      expect(router.state.location.pathname).toBe(`/company/shifts/${office.publicId}`),
    );
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  /**
   * @given The question about leaving, open over a running save.
   * @when The save fails.
   * @then The question closes and the form keeps what was typed and says what happened.
   */
  it("closes the leaving question when the save fails", async () => {
    const { router, reply, name } = await saveSlowly();
    await askToLeave();

    reply.resolve(uncertain());

    const message = await screen.findByText(/It is not certain that this was saved/);
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    await waitFor(() => expect(message).toHaveFocus());
    expect(name).toHaveValue("Office");
    expect(router.state.location.pathname).toBe("/company/shifts/new");
  });

  /**
   * @given A reader who may add Shifts but not read them.
   * @when A Shift is saved.
   * @then They stay, are told it was saved, and nothing leads to a page they may not see.
   */
  it("keeps a reader who cannot read on the form", async () => {
    const { network, router } = renderShifts({
      path: "/company/shifts/new",
      permissions: ["company-access-policies:read", "company-shifts:create"],
    });
    network.on("POST /api/v1/company/shifts", () => ({ status: 201, body: office }));
    const save = await screen.findByRole("button", { name: "Save shift" });
    await waitFor(() => expect(save).toBeEnabled());
    expect(screen.queryByRole("link", { name: "All shifts" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Cancel" })).not.toBeInTheDocument();
    const name = screen.getByLabelText("Shift name");
    fireEvent.change(name, { target: { value: "Office" } });
    fireEvent.click(save);

    expect(await screen.findByText("Shift saved.")).toBeVisible();
    expect(router.state.location.pathname).toBe("/company/shifts/new");
    await waitFor(() => expect(name).toHaveFocus());
    expect(name).toHaveValue("");
  });

  /**
   * @given A remote day.
   * @when It is switched off and on again.
   * @then It is remote again.
   */
  it("remembers a day's place while it is off", async () => {
    await openNew();
    click("Edit Monday", row("Monday"));
    click("Remote", row("Monday"));

    click("Monday");
    click("Monday");

    expect(within(row("Monday")).getByRole("button", { name: "Remote" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  /**
   * @given A day being edited.
   * @when A second period is added and removed, and the usual hours are taken back.
   * @then Focus goes to the new period, to the button that adds it, and to the day's first control.
   */
  it("keeps focus on the day being edited", async () => {
    await openNew();
    click("Edit Monday", row("Monday"));

    click("Second period", row("Monday"));
    expect(screen.getByRole("combobox", { name: "Monday: second start" })).toHaveFocus();
    click("Remove second period", row("Monday"));
    expect(within(row("Monday")).getByRole("button", { name: "Second period" })).toHaveFocus();
    click("Use the usual hours", row("Monday"));

    expect(within(row("Monday")).getByRole("button", { name: "Onsite" })).toHaveFocus();
  });

  /**
   * @given The new Shift screen.
   * @when Enter is pressed in a time box and on the checkbox.
   * @then Neither is left to submit the form.
   */
  it("saves on Enter only from the name", async () => {
    await openNew();
    const enter = (element: HTMLElement) => fireEvent.keyDown(element, { key: "Enter" });

    expect(enter(usualBox("start"))).toBe(false);
    expect(enter(screen.getByRole("checkbox", { name: "Works on holidays" }))).toBe(false);
    expect(enter(screen.getByLabelText("Shift name"))).toBe(true);
  });

  /**
   * @given A day with a problem of its own.
   * @when It is being edited.
   * @then Its time boxes are described by the problem.
   */
  it("ties a day's problem to its time boxes", async () => {
    await openNew();
    click("Edit Tuesday", row("Tuesday"));

    typeTime("Tuesday: end", "09:00");

    expect(screen.getByRole("combobox", { name: "Tuesday: end" })).toHaveAccessibleDescription(
      "A period cannot start and end at the same time.",
    );
  });

  /**
   * @given Usual hours that are wrong.
   * @when The week is looked at.
   * @then No day that follows them shows a length.
   */
  it("shows no length for days that follow wrong usual hours", async () => {
    await openNew();

    typeTime("Usual hours: end", "09:00");

    expect(within(row("Monday")).queryByText("0 h")).not.toBeInTheDocument();
    expect(within(row("Thursday")).queryByText("0 h")).not.toBeInTheDocument();
  });

  /**
   * @given Usual hours that start and end together.
   * @when The week is looked at.
   * @then The problem is said once, beside the usual hours, and their boxes are marked.
   */
  it("says a problem of the usual hours once", async () => {
    await openNew();

    typeTime("Usual hours: end", "09:00");

    expect(screen.getAllByText("A period cannot start and end at the same time.")).toHaveLength(1);
    expect(usualBox("end")).toHaveAttribute("aria-invalid", "true");
    expect(usualBox("end")).toHaveAccessibleDescription(
      "A period cannot start and end at the same time.",
    );
  });

  /**
   * @given Usual hours that are not whole.
   * @when The week is looked at.
   * @then Lengths read in hours and minutes.
   */
  it("shows lengths in hours and minutes", async () => {
    await openNew();

    typeTime("Usual hours: end", "16:20");

    expect(within(row("Sunday")).getByText("7 h 20 min")).toBeVisible();
    expect(screen.getByText("36 h 40 min a week, 5 working days, 2 days off.")).toBeVisible();
  });

  /**
   * @given The week on the 24-hour clock.
   * @when The 12-hour clock is chosen.
   * @then The hour labels over the bars follow.
   */
  it("labels the hours of the bars on the chosen clock", async () => {
    await openNew();
    expect(screen.getByText("18:00")).toBeInTheDocument();

    click("12-hour");

    expect(screen.getByText("6 PM")).toBeInTheDocument();
    expect(screen.queryByText("18:00")).not.toBeInTheDocument();
  });
});

describe("A list or Shift that cannot be trusted", () => {
  const path = `/company/shifts/${office.publicId}`;

  /**
   * @given A list that fails to load once.
   * @when Try again is pressed.
   * @then The Shifts are shown.
   */
  it("retries a list that failed to load", async () => {
    const { network } = renderShifts();
    network.on("GET /api/v1/company/shifts", uncertain);
    const retry = await screen.findByRole("button", { name: "Try again" });
    network.on("GET /api/v1/company/shifts", () => ({ status: 200, body: { items: [office] } }));

    fireEvent.click(retry);

    expect(await screen.findAllByRole("link", { name: "Office" })).not.toHaveLength(0);
  });

  /**
   * @given An empty list and a reader who cannot add.
   * @when It is opened.
   * @then It does not tell them to add.
   */
  it("does not tell a reader who cannot add to add", async () => {
    renderShifts({ items: [], permissions: ["company-shifts:read"] });

    expect(await screen.findByText("No shifts yet")).toBeVisible();
    expect(screen.queryByText(/A normal week only needs a name/)).not.toBeInTheDocument();
  });

  /**
   * @given A deletion the server carries out but answers with a failure.
   * @when It is confirmed.
   * @then The failure is an alert and the list is read again.
   */
  it("alerts and refreshes after an uncertain delete", async () => {
    const items = [office];
    const { network } = renderShifts({ items, staleTime: Number.POSITIVE_INFINITY });
    network.on("DELETE /api/v1/company/shifts/{shiftPublicId}", () => {
      items.length = 0;
      return uncertain();
    });
    const [remove] = await screen.findAllByRole("button", { name: "Delete Office" });
    await waitFor(() => expect(remove).toBeEnabled());
    fireEvent.click(remove as HTMLElement);
    click("Delete", screen.getByRole("dialog"));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "It is not certain that this was deleted.",
    );
    expect(await screen.findByText("No shifts yet")).toBeInTheDocument();
  });

  /**
   * @given A Shift just deleted from its page.
   * @when The reader goes back.
   * @then The deleted Shift is not shown from memory.
   */
  it("forgets a deleted shift", async () => {
    const { network, router } = renderShifts({ path, staleTime: Number.POSITIVE_INFINITY });
    network.on("DELETE /api/v1/company/shifts/{shiftPublicId}", () => ({ status: 204 }));
    const remove = await screen.findByRole("button", { name: "Delete Office" });
    await waitFor(() => expect(remove).toBeEnabled());
    fireEvent.click(remove);
    click("Delete", screen.getByRole("dialog"));
    await waitFor(() => expect(router.state.location.pathname).toBe("/company/shifts"));
    network.on("GET /api/v1/company/shifts/{shiftPublicId}", notFound);

    router.history.back();

    await waitFor(() => expect(router.state.location.pathname).toBe(path));
    await waitFor(() =>
      expect(network.count("GET /api/v1/company/shifts/{shiftPublicId}")).toBe(2),
    );
    expect(screen.queryByRole("heading", { name: "Office" })).not.toBeInTheDocument();
  });

  /**
   * @given A Shift someone else has deleted.
   * @when The reader tries to rename it.
   * @then The page behind stops showing it.
   */
  it("shows that a shift being renamed is gone", async () => {
    const { network } = renderShifts({ path });
    const rename = await screen.findByRole("button", { name: "Rename Office" });
    await waitFor(() => expect(rename).toBeEnabled());
    network.on("PATCH /api/v1/company/shifts/{shiftPublicId}", notFound);
    network.on("GET /api/v1/company/shifts/{shiftPublicId}", notFound);
    fireEvent.click(rename);
    const dialog = screen.getByRole("dialog");
    fireEvent.change(within(dialog).getByLabelText("Shift name"), { target: { value: "Desk" } });
    click("Save name", dialog);

    await waitFor(() =>
      expect(screen.queryByRole("heading", { name: "Office" })).not.toBeInTheDocument(),
    );
  });

  /**
   * @given A Rotation of four days.
   * @when It is opened.
   * @then Its days are numbered and the total is over those days.
   */
  it("shows a rotation by numbered days", async () => {
    const rotation = {
      ...office,
      repeats: "rotation" as const,
      days: [normal, normal, off, off],
    };
    renderShifts({ path, items: [rotation as unknown as typeof office] });

    await screen.findByRole("heading", { level: 1, name: "Office" });
    expect(within(row("Day 1")).getByText("09:00 to 17:00")).toBeVisible();
    expect(within(row("Day 4")).getByText("Off")).toBeVisible();
    expect(screen.queryByRole("listitem", { name: "Day 5" })).not.toBeInTheDocument();
    expect(screen.getByText("16 hours in 4 days, 2 working days, 2 days off.")).toBeVisible();
  });
});
