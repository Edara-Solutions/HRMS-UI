import { afterEach, describe, expect, it, setSystemTime } from "bun:test";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

import type { ShiftDay } from "@/features/company-shifts";
import { useCompanySession } from "@/shared/auth";
import { usePreferencesStore } from "@/shared/config";
import { i18next } from "@/shared/i18n";

import { companySessionFixture } from "../../../../test/audience-fixtures";
import { accessPolicyBody } from "../../../../test/company-organization-fixtures";
import { problemBody } from "../../../../test/operation-fakes";
import { operationNetwork } from "../../../../test/operation-request-mock";
import type { Shift } from "../api/company-shifts";
import { NewShiftPage } from "./new-shift-page";
import { ShiftPage } from "./shift-page";
import { ShiftsPage } from "./shifts-page";

// The router restores scroll on navigation, which jsdom cannot do.
window.scrollTo = () => {};

const at = "2026-04-01T00:00:00.000Z";
const normal: ShiftDay = { kind: "onsite", periods: [{ start: "09:00", end: "17:00" }] };
const off: ShiftDay = { kind: "off" };
const office: Shift = {
  publicId: "a0d67fb0-9562-4d94-a6d4-dce8e3ac17b6",
  name: "Office",
  nameLanguage: "en",
  secondName: null,
  repeats: "week",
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
  items?: Shift[];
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
  setSystemTime();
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

describe("Pressing twice at once", () => {
  /**
   * @given A new Shift ready to be saved.
   * @when Save is pressed twice before the page is drawn again.
   * @then One Shift is sent.
   */
  it("creates one shift", async () => {
    const { network, save, name } = await openNew();
    network.on("POST /api/v1/company/shifts", () => ({ status: 201, body: office }));
    fireEvent.change(name, { target: { value: "Office" } });

    fireEvent.click(save);
    fireEvent.click(save);

    await screen.findByText("40 hours a week, 5 working days, 2 days off.");
    await waitFor(() => expect(network.count("POST /api/v1/company/shifts")).toBeGreaterThan(0));
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(network.count("POST /api/v1/company/shifts")).toBe(1);
  });

  /**
   * @given A new name typed for a Shift.
   * @when The form is sent twice before the page is drawn again.
   * @then One rename is sent.
   */
  it("renames once", async () => {
    const { network } = renderShifts();
    const key = "PATCH /api/v1/company/shifts/{shiftPublicId}";
    network.on(key, () => ({ status: 200, body: { ...office, name: "Desk" } }));
    const [rename] = await screen.findAllByRole("button", { name: "Rename Office" });
    await waitFor(() => expect(rename).toBeEnabled());
    fireEvent.click(rename as HTMLElement);
    const dialog = screen.getByRole("dialog");
    fireEvent.change(within(dialog).getByLabelText("Shift name"), { target: { value: "Desk" } });
    const save = within(dialog).getByRole("button", { name: "Save name" });

    fireEvent.click(save);
    fireEvent.click(save);

    expect(await screen.findByText("Shift renamed.")).toBeVisible();
    expect(network.count(key)).toBe(1);
  });

  /**
   * @given The question whether to delete a Shift.
   * @when It is confirmed twice before the page is drawn again.
   * @then One delete is sent.
   */
  it("deletes once", async () => {
    const items = [office];
    const { network } = renderShifts({ items });
    const key = "DELETE /api/v1/company/shifts/{shiftPublicId}";
    network.on(key, () => {
      items.length = 0;
      return { status: 204 };
    });
    const [remove] = await screen.findAllByRole("button", { name: "Delete Office" });
    await waitFor(() => expect(remove).toBeEnabled());
    fireEvent.click(remove as HTMLElement);
    const confirm = within(screen.getByRole("dialog")).getByRole("button", { name: "Delete" });

    fireEvent.click(confirm);
    fireEvent.click(confirm);

    expect(await screen.findByText("Shift deleted.")).toBeVisible();
    expect(network.count(key)).toBe(1);
  });
});

describe("A new weekly Shift", () => {
  /**
   * @given The new Shift screen.
   * @when A name is typed and Enter is pressed.
   * @then A normal week is saved and its page opens.
   * @reviewed ce9eb47f7e5fa559b4f1be07
   */
  it("saves a normal week from a name and Enter", async () => {
    const { network, router, name } = await openNew();
    network.on("POST /api/v1/company/shifts", (input) => {
      expect(input).toEqual({
        body: { name: "Office", repeats: "week", days: office.days, worksOnHolidays: false },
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
   * @reviewed e93effab995b5fe73f49ba5c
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
          repeats: "week",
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
   * @reviewed c4d59a8182a7a5d73f878bb1
   */
  it("keeps focus on the day being edited", async () => {
    await openNew();
    click("Edit Monday", row("Monday"));

    click("Second period", row("Monday"));
    expect(screen.getByRole("combobox", { name: "Monday: second start" })).toHaveFocus();
    click("Remove second period", row("Monday"));
    expect(within(row("Monday")).getByRole("button", { name: "Second period" })).toHaveFocus();
    typeTime("Monday: start", "10:00");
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
});

const rotationOf = (days: ShiftDay[], name = "Crew"): Shift => ({
  ...office,
  name,
  repeats: "rotation",
  days,
});
const late: ShiftDay = { kind: "onsite", periods: [{ start: "14:00", end: "22:00" }] };

async function openRotation() {
  const app = await openNew();
  click("Rotation");
  return app;
}

const count = (label: "Days on" | "Nights on" | "Days off", value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const cycleRows = () =>
  within(screen.getByRole("list", { name: "The cycle" })).getAllByRole("listitem");
const preview = () => screen.getByRole("list", { name: "Two-week preview" });

describe("A new Rotation", () => {
  /**
   * @given A new Shift.
   * @when Rotation is chosen.
   * @then It starts as 4 days on and 2 off, with its average and two weeks of dates.
   */
  it("starts as 4 on 2 off with a two-week preview", async () => {
    await openRotation();

    expect(cycleRows()).toHaveLength(6);
    expect(
      screen.getByText("4 days on, 2 days off, 09:00 to 17:00. 37 h 20 min a week on average."),
    ).toBeVisible();
    expect(within(preview()).getAllByRole("listitem")).toHaveLength(14);
    expect(within(preview()).getAllByText("Day 1")).toHaveLength(3);
    expect(
      screen.getByText(
        "Only a preview. Each person or team can start the cycle on a different day.",
      ),
    ).toBeVisible();
  });

  /**
   * @given A Rotation chosen from a preset.
   * @when It is saved.
   * @then It is sent as a Rotation with those days.
   */
  it("saves a preset as a Rotation", async () => {
    const { network, save, name } = await openRotation();
    let sent: unknown;
    network.on("POST /api/v1/company/shifts", (input) => {
      sent = input;
      return { status: 201, body: rotationOf([normal, off]) };
    });
    click("6 on, 1 off");
    fireEvent.change(name, { target: { value: "Crew" } });
    fireEvent.click(save);

    await waitFor(() =>
      expect(sent).toEqual({
        body: {
          name: "Crew",
          repeats: "rotation",
          days: [normal, normal, normal, normal, normal, normal, off],
          worksOnHolidays: false,
        },
      }),
    );
  });

  /**
   * @given A week with a name, usual hours and a remote Monday.
   * @when It is switched to a Rotation and back.
   * @then The name and hours are kept both ways and the week is as it was.
   */
  it("keeps what was typed when the kind of Shift changes", async () => {
    const { name } = await openNew();
    fireEvent.change(name, { target: { value: "Crew" } });
    typeTime("Usual hours: end", "16:00");
    click("Edit Monday", row("Monday"));
    click("Remote", row("Monday"));

    click("Rotation");
    expect(name).toHaveValue("Crew");
    expect(within(row("Day 1")).getByText("09:00 to 16:00")).toBeVisible();
    click("Every week");

    expect(name).toHaveValue("Crew");
    expect(within(row("Monday")).getByText("Remote")).toBeVisible();
    expect(screen.queryByRole("list", { name: "Two-week preview" })).not.toBeInTheDocument();
  });

  /**
   * @given Alternating weeks.
   * @when 14 days are set and one of the second week is edited.
   * @then Every day is there and the preview follows.
   */
  it("edits longer patterns day by day", async () => {
    await openRotation();

    count("Days on", "14");
    count("Days off", "0");
    expect(cycleRows()).toHaveLength(14);
    click("Edit Day 9", row("Day 9"));
    typeTime("Day 9: start", "14:00");
    typeTime("Day 9: end", "22:00");

    expect(within(preview()).getByText("14:00 to 22:00")).toBeVisible();
    expect(
      screen.getByText("14 days on, different hours. 56 hours a week on average."),
    ).toBeVisible();
  });

  /**
   * @given More than 56 days.
   * @when The Shift is saved.
   * @then The counts are marked with what is wrong, take focus and nothing is sent.
   */
  it("refuses a cycle longer than 56 days", async () => {
    const { network, save, name } = await openRotation();
    fireEvent.change(name, { target: { value: "Crew" } });
    count("Days on", "50");
    count("Days off", "7");
    fireEvent.click(save);

    const problem = screen.getByText("A Rotation needs 1 to 56 days.");
    expect(screen.getByLabelText("Days on")).toHaveAccessibleDescription(problem.textContent ?? "");
    expect(screen.getByLabelText("Days off")).toHaveAttribute("aria-invalid", "true");
    expect(problem).toHaveFocus();
    expect(network.count("POST /api/v1/company/shifts")).toBe(0);
  });

  async function chooseFifteenth() {
    click("First day");
    const dialog = screen.getByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: /^Friday,? 15 January 2027$/ }));
    click("Apply date", dialog);
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  }
  const firstPreviewed = () => within(preview()).getAllByRole("listitem")[0];

  /**
   * @given A Rotation being set up on 4 January 2027.
   * @when The 15th is chosen as the first day, and the Shift is switched to a week and back.
   * @then The preview still starts on the 15th.
   */
  it("previews from a chosen first day", async () => {
    setSystemTime(new Date("2027-01-04T09:00:00Z"));
    await openRotation();
    expect(firstPreviewed()).toHaveTextContent(/Mon,? 4 Jan/);

    await chooseFifteenth();
    expect(firstPreviewed()).toHaveTextContent(/Fri,? 15 Jan/);
    expect(firstPreviewed()).toHaveTextContent("Day 1");
    click("Every week");
    click("Rotation");

    expect(firstPreviewed()).toHaveTextContent(/Fri,? 15 Jan/);
  });

  /**
   * @given A Company whose calendar is already on the next day.
   * @when The preview is shown.
   * @then It starts on the Company's today.
   */
  it("starts the preview on the Company's today", async () => {
    setSystemTime(new Date("2027-01-04T23:00:00Z"));
    await openRotation();
    const session = companySessionFixture({ permissions: all });
    act(() =>
      useCompanySession.getState().setSession({
        ...session,
        user: { ...session.user, companyTimeZone: "Pacific/Auckland" },
      }),
    );

    expect(firstPreviewed()).toHaveTextContent(/Tue,? 5 Jan/);
  });

  /**
   * @given A day on switched off by hand and a day off switched on.
   * @when A preset is chosen and Days on is changed.
   * @then The two days stay as set, the others follow and the count of them is said.
   */
  it("keeps days set by hand when the pattern changes", async () => {
    await openRotation();
    const setKind = (day: number, kind: "Off" | "Onsite") => {
      click(`Edit Day ${day}`, row(`Day ${day}`));
      click(kind, row(`Day ${day}`));
    };
    const onDay = (day: number) => within(row(`Day ${day}`)).queryByText("09:00 to 17:00");

    setKind(2, "Off");
    expect(screen.getByText("1 day changed by hand")).toBeVisible();
    setKind(6, "Onsite");
    click("5 on, 2 off");
    count("Days on", "2");
    count("Days on", "5");

    expect(screen.getByText("2 days changed by hand")).toBeVisible();
    expect(onDay(2)).not.toBeInTheDocument();
    expect(onDay(5)).toBeVisible();
    expect(onDay(6)).toBeVisible();
    click("Reset");
    expect(onDay(2)).toBeVisible();
    expect(onDay(6)).not.toBeInTheDocument();
    expect(screen.queryByText(/changed by hand/)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /(Edit|Done with) Day 1$/ })).toHaveFocus();
  });

  /**
   * @given A day set by hand and then set back to what the pattern says.
   * @when The pattern changes.
   * @then The day follows it again.
   */
  it("follows the pattern again once a day is set as the pattern says", async () => {
    await openRotation();
    click("Edit Day 4", row("Day 4"));
    click("Off", row("Day 4"));
    click("Onsite", row("Day 4"));
    expect(screen.queryByText(/changed by hand/)).not.toBeInTheDocument();

    count("Days on", "3");

    expect(within(row("Day 4")).queryByText("09:00 to 17:00")).not.toBeInTheDocument();
  });

  /**
   * @given A count left empty, or typed with something that is not a whole number.
   * @when The Shift is saved.
   * @then That box says so, takes focus and nothing is sent.
   */
  it("asks for a number in an empty or unreadable box", async () => {
    const { network, save, name } = await openRotation();
    fireEvent.change(name, { target: { value: "Crew" } });
    for (const text of ["", "2.5"]) {
      count("Days off", text);
      fireEvent.click(save);

      const box = screen.getByLabelText("Days off");
      expect(box).toHaveValue(text);
      expect(box).toHaveAccessibleDescription("Enter a number");
      expect(screen.getByLabelText("Days on")).toHaveAttribute("aria-invalid", "false");
      expect(screen.getByText("Enter a number")).toHaveFocus();
    }
    expect(network.count("POST /api/v1/company/shifts")).toBe(0);
    count("Days off", "\u0663");
    expect(cycleRows()).toHaveLength(7);
  });

  /**
   * @given The last day of a long cycle open.
   * @when The cycle shrinks past it and grows again.
   * @then No day is open.
   */
  it("closes the open day when it is gone", async () => {
    await openRotation();
    count("Days on", "14");
    click("Edit Day 9", row("Day 9"));

    count("Days on", "4");
    count("Days on", "14");

    expect(screen.queryByRole("button", { name: "Done with Day 9" })).not.toBeInTheDocument();
  });

  /**
   * @given A cycle too long to show at once.
   * @when It is looked for by name.
   * @then The scrolling area is a named region.
   */
  it("names the scrolling area", async () => {
    await openRotation();
    count("Days on", "20");

    expect(screen.getByRole("region", { name: "The cycle" })).toBeInTheDocument();
  });

  /**
   * @given A day open in a week, after an earlier save was refused.
   * @when The Shift is saved again.
   * @then The day stays open.
   */
  it("leaves the open day alone when saving again", async () => {
    const { network, save, name } = await openNew();
    network.on("POST /api/v1/company/shifts", () => uncertain());
    fireEvent.change(name, { target: { value: "Crew" } });
    fireEvent.click(save);
    await screen.findByText(/It is not certain/);
    await waitFor(() => expect(save).toBeEnabled());
    click("Edit Monday", row("Monday"));

    fireEvent.click(save);
    await waitFor(() => expect(network.count("POST /api/v1/company/shifts")).toBe(2));

    expect(screen.getByRole("button", { name: "Done with Monday" })).toBeInTheDocument();
  });

  /**
   * @given Someone who may add Shifts but not read them.
   * @when A Rotation is saved.
   * @then They are told it was saved and the form is a new one again.
   */
  it("saves a Rotation without the permission to read", async () => {
    const { network } = renderShifts({
      path: "/company/shifts/new",
      permissions: ["company-access-policies:read", "company-shifts:create"],
    });
    network.on("POST /api/v1/company/shifts", () => ({
      status: 201,
      body: rotationOf([normal, off]),
    }));
    const save = await screen.findByRole("button", { name: "Save shift" });
    await waitFor(() => expect(save).toBeEnabled());
    click("Rotation");
    fireEvent.change(screen.getByLabelText("Shift name"), { target: { value: "Crew" } });
    fireEvent.click(save);

    expect(await screen.findByText("Shift saved.")).toBeVisible();
    expect(screen.getByLabelText("Shift name")).toHaveValue("");
    expect(screen.getByRole("list", { name: "The week" })).toBeInTheDocument();
  });
});

describe("A saved Rotation", () => {
  const path = `/company/shifts/${office.publicId}`;

  /**
   * @given A Rotation of two days on and two off.
   * @when It is opened.
   * @then Its days, pattern, average and preview are shown.
   */
  it("shows its pattern, average and preview", async () => {
    renderShifts({ path, items: [rotationOf([normal, normal, off, off])] });

    await screen.findByRole("heading", { level: 1, name: "Crew" });
    expect(within(row("Day 1")).getByText("09:00 to 17:00")).toBeVisible();
    expect(within(row("Day 4")).getByText("Off")).toBeVisible();
    expect(screen.queryByRole("listitem", { name: "Day 5" })).not.toBeInTheDocument();
    expect(
      screen.getByText("2 days on, 2 days off, 09:00 to 17:00. 28 hours a week on average."),
    ).toBeVisible();
    expect(within(preview()).getAllByRole("listitem")).toHaveLength(14);
  });

  /**
   * @given The portal in Arabic.
   * @when A saved Rotation is opened.
   * @then The preview's dates use the same digits as its day numbers and times.
   */
  it("uses one set of digits in the Arabic preview", async () => {
    setSystemTime(new Date("2027-01-04T09:00:00Z"));
    usePreferencesStore.setState({ locale: "ar" });
    await i18next.changeLanguage("ar");
    renderShifts({ path, items: [rotationOf([normal, off])] });
    await screen.findByRole("heading", { level: 1, name: "Crew" });

    const section = screen.getByRole("region", { name: "معاينة أسبوعين" });

    expect(section.textContent).toContain("4");
    expect(section.textContent).not.toMatch(/[\u0660-\u0669]/);
  });

  /**
   * @given Rotations in the list: one set of hours, two sets, and a long one.
   * @when The list is opened.
   * @then Each is said short, and the long one gives its length in words.
   */
  it("says a Rotation short in the list", async () => {
    const long = Array.from({ length: 56 }, (_, index) => (index < 28 ? normal : off));
    renderShifts({
      items: [
        rotationOf([normal, normal, off], "Plain"),
        { ...rotationOf([normal, late, off], "Mixed"), publicId: crypto.randomUUID() },
        { ...rotationOf(long, "Long"), publicId: crypto.randomUUID() },
      ],
    });

    await screen.findAllByText("Plain");
    expect(screen.getAllByText("2 days on, 1 day off, 09:00 to 17:00")).not.toHaveLength(0);
    expect(screen.getAllByText("2 days on, 1 day off, different hours")).not.toHaveLength(0);
    expect(screen.getAllByText("28 days on, 28 days off, 09:00 to 17:00")).not.toHaveLength(0);
    expect(screen.getAllByText("56 days")).not.toHaveLength(0);
  });

  /**
   * @given The portal in Arabic.
   * @when Rotations of 1, 2, 3 and 11 days on are listed.
   * @then Days take the Arabic form for each number.
   * @reviewed 40a6cb1e56e57c298d37a10a
   */
  it("counts days in Arabic", async () => {
    usePreferencesStore.setState({ locale: "ar" });
    await i18next.changeLanguage("ar");
    renderShifts({
      items: [1, 2, 3, 11].map((on) => ({
        ...rotationOf(
          Array.from({ length: on }, () => normal),
          `R${on}`,
        ),
        publicId: crypto.randomUUID(),
      })),
    });

    await screen.findAllByText("R11");
    for (const words of ["يوم عمل واحد", "يوما عمل", "3 أيام عمل", "11 يوم عمل"]) {
      expect(screen.getAllByText(new RegExp(`^${words}،`))).not.toHaveLength(0);
    }
  });
});

const pick = (name: RegExp) => fireEvent.click(screen.getByRole("button", { name }));
const dayHours: ShiftDay = { kind: "onsite", periods: [{ start: "07:00", end: "19:00" }] };
const nightHours: ShiftDay = { kind: "onsite", periods: [{ start: "19:00", end: "07:00" }] };

describe("Day shifts and night shifts", () => {
  /**
   * @given A new week.
   * @when The night choice beside the usual hours is pressed and the Shift is saved.
   * @then Every working day is a night, said so under the boxes, and is sent that way.
   */
  it("makes a night week from the quick choice", async () => {
    const { network, save, name } = await openNew();
    let sent: unknown;
    network.on("POST /api/v1/company/shifts", (input) => {
      sent = input;
      return { status: 201, body: office };
    });

    pick(/^Night 22:00 to 06:00$/);

    expect(screen.getByRole("button", { name: /^Night 22:00/ })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.getByRole("combobox", { name: "Usual hours: start" })).toHaveValue("22:00");
    expect(screen.getByText("Ends the next day, 8 h")).toBeVisible();
    fireEvent.change(name, { target: { value: "Nights" } });
    fireEvent.click(save);
    const night = { kind: "onsite", periods: [{ start: "22:00", end: "06:00" }] };
    await waitFor(() =>
      expect(sent).toMatchObject({ body: { days: [night, night, night, night, night, off, off] } }),
    );
  });

  /**
   * @given An evening ending at midnight.
   * @when It is typed.
   * @then It ends at midnight, not the next day, and is not marked as a night.
   */
  it("says an end at midnight as midnight", async () => {
    await openNew();

    typeTime("Usual hours: start", "16:00");
    typeTime("Usual hours: end", "00:00");

    expect(screen.getByText("Ends at midnight, 8 h")).toBeVisible();
    expect(within(row("Sunday")).getByText("16:00 to 00:00, ends at midnight")).toBeVisible();
    expect(screen.queryByText(/next day/)).not.toBeInTheDocument();
  });

  /**
   * @given A start in the evening.
   * @when The list of end times is opened.
   * @then Times before the start say they are on the next day, and midnight does not.
   */
  it("marks the end times that fall on the next day", async () => {
    await openNew();
    typeTime("Usual hours: start", "22:00");

    fireEvent.click(screen.getByRole("combobox", { name: "Usual hours: end" }));

    expect(screen.getByRole("option", { name: "06:00 next day" })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "23:00" })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "00:00" })).toBeInTheDocument();
  });

  /**
   * @given A new Rotation.
   * @when 2 days, 2 nights, 4 off is chosen and saved.
   * @then The hours are set for both, the pattern is said and the eight days are sent.
   */
  it("sets days and nights from the preset", async () => {
    const { network, save, name } = await openRotation();
    let sent: unknown;
    network.on("POST /api/v1/company/shifts", (input) => {
      sent = input;
      return { status: 201, body: rotationOf([dayHours, off]) };
    });

    click("2 days, 2 nights, 4 off");

    expect(screen.getByRole("combobox", { name: "Day hours: start" })).toHaveValue("07:00");
    expect(screen.getByRole("combobox", { name: "Night hours: end" })).toHaveValue("07:00");
    expect(
      screen.getByText(
        "2 days on 07:00 to 19:00, 2 nights on 19:00 to 07:00, 4 days off. 42 hours a week on average.",
      ),
    ).toBeVisible();
    fireEvent.change(name, { target: { value: "Crew" } });
    fireEvent.click(save);
    await waitFor(() =>
      expect(sent).toMatchObject({
        body: { days: [dayHours, dayHours, nightHours, nightHours, off, off, off, off] },
      }),
    );
  });

  /**
   * @given Hours typed by hand.
   * @when The days and nights preset is chosen.
   * @then The typed hours stay.
   */
  it("leaves hours typed by hand", async () => {
    await openRotation();
    typeTime("Usual hours: start", "08:00");

    click("2 days, 2 nights, 4 off");

    expect(screen.getByRole("combobox", { name: "Day hours: start" })).toHaveValue("08:00");
    expect(screen.getByRole("combobox", { name: "Night hours: start" })).toHaveValue("19:00");
  });

  /**
   * @given One night given hours of its own.
   * @when The pattern changes and the night is returned to the usual.
   * @then Its hours stay through the change, and then are the night hours again.
   */
  it("keeps one night's own hours and returns it to the night hours", async () => {
    await openRotation();
    click("2 days, 2 nights, 4 off");
    click("Edit Day 3", row("Day 3"));
    typeTime("Day 3: start", "20:00");

    count("Nights on", "3");

    expect(within(row("Day 3")).getByText("20:00 to 07:00, ends the next day")).toBeVisible();
    expect(screen.getByText("1 day changed by hand")).toBeVisible();
    click("Use the usual hours", row("Day 3"));
    expect(within(row("Day 3")).getByText("19:00 to 07:00, ends the next day")).toBeVisible();
  });

  /**
   * @given A week whose Saturday is a night running past Sunday's start.
   * @when The hours are typed.
   * @then Both days are named with the earliest start that works, which then is accepted.
   */
  it("names both days where a night runs into the next", async () => {
    await openNew();
    click("Saturday");
    click("Edit Saturday", row("Saturday"));
    typeTime("Saturday: start", "22:00");
    typeTime("Saturday: end", "10:00");

    expect(
      screen.getByText(
        "Saturday's night ends at 10:00, after Sunday starts at 09:00. Start Sunday at 10:00 or later.",
      ),
    ).toBeVisible();
    click("Edit Sunday", row("Sunday"));
    typeTime("Sunday: start", "10:00");
    expect(screen.queryByText(/night ends at/)).not.toBeInTheDocument();
  });

  /**
   * @given A saved Rotation of days and nights.
   * @when The list and its page are shown.
   * @then Days and nights are told apart.
   */
  it("tells days from nights in a saved Rotation", async () => {
    const days = [dayHours, dayHours, nightHours, nightHours, off, off, off, off];
    const words = "2 days on 07:00 to 19:00, 2 nights on 19:00 to 07:00, 4 days off";
    renderShifts({ items: [rotationOf(days)] });
    await screen.findAllByText("Crew");
    expect(screen.getAllByText(words)).not.toHaveLength(0);
    cleanup();

    renderShifts({ path: `/company/shifts/${office.publicId}`, items: [rotationOf(days)] });

    await screen.findByRole("heading", { level: 1, name: "Crew" });
    expect(screen.getByText(`${words}. 42 hours a week on average.`)).toBeVisible();
  });

  /**
   * @given The portal in Arabic on a 12-hour clock.
   * @when A night is chosen.
   * @then The choice, the note and the nights of a Rotation read in Arabic.
   */
  it("says a night in Arabic on a 12-hour clock", async () => {
    usePreferencesStore.setState({ locale: "ar", clock: "12h" });
    await i18next.changeLanguage("ar");
    renderShifts({ path: "/company/shifts/new", items: [] });
    const night = await screen.findByRole("button", { name: /^ليل 10:00 م إلى 6:00 ص$/ });

    fireEvent.click(night);

    expect(screen.getByText("تنتهي في اليوم التالي، 8 س")).toBeVisible();
    pick(/^نهار /);
    click("تناوب");
    click("يومان، ليلتان، 4 راحة");
    expect(screen.getByText(/ليلتا عمل 7:00 م إلى 7:00 ص/)).toBeVisible();
  });
});

describe("Too little rest", () => {
  const usual = "11 hours or more is usual.";
  const evening = (day: string) => {
    click(`Edit ${day}`, row(day));
    typeTime(`${day}: start`, "16:00");
    typeTime(`${day}: end`, "00:00");
  };

  /**
   * @given A Monday ending at midnight before a 09:00 start.
   * @when The week is looked at and saved.
   * @then A calm notice names the days, their rows are marked and saving works.
   */
  it("warns under the days and still saves", async () => {
    const { network, save, name } = await openNew();
    network.on("POST /api/v1/company/shifts", () => ({ status: 201, body: office }));

    evening("Monday");

    const notice = screen.getByText(`Only 9 hours of rest between Monday and Tuesday. ${usual}`);
    expect(notice).toHaveAttribute("role", "status");
    expect(within(row("Monday")).getByText("Short rest")).toBeInTheDocument();
    expect(within(row("Tuesday")).getByText("Short rest")).toBeInTheDocument();
    expect(within(row("Sunday")).queryByText("Short rest")).not.toBeInTheDocument();
    expect(screen.getByRole("img", { name: "About rest between days" })).toBeInTheDocument();
    fireEvent.change(name, { target: { value: "Office" } });
    fireEvent.click(save);
    await waitFor(() => expect(network.count("POST /api/v1/company/shifts")).toBe(1));
  });

  /**
   * @given Three short rests of two lengths.
   * @when The week is looked at.
   * @then The first two are named, shortest first, and the rest counted.
   */
  it("names two and counts the others", async () => {
    await openNew();

    evening("Sunday");
    evening("Tuesday");
    click("Edit Wednesday", row("Wednesday"));
    typeTime("Wednesday: end", "23:00");

    expect(
      screen.getByText(
        `Only 9 hours of rest between Sunday and Monday, 9 hours between Tuesday and Wednesday, and 1 more. ${usual}`,
      ),
    ).toBeVisible();
  });

  /**
   * @given The same short rest between every pair of working days, then an unfinished time.
   * @when The week is looked at.
   * @then It is said once for the whole Shift, and not at all while a time is missing.
   */
  it("says one rest for the whole Shift and waits for whole hours", async () => {
    await openNew();

    typeTime("Usual hours: start", "22:00");
    typeTime("Usual hours: end", "13:00");

    expect(screen.getByText(`Only 9 hours of rest between working days. ${usual}`)).toBeVisible();
    typeTime("Usual hours: end", "");
    expect(screen.queryByText(/hours of rest/)).not.toBeInTheDocument();
  });

  /**
   * @given A Saturday evening before Sunday, and a cycle's last night before Day 1.
   * @when Each is typed.
   * @then The last day is followed by the first, and a night ending as a day starts is no rest.
   */
  it("warns across the end of the week and of a cycle", async () => {
    await openNew();
    click("Saturday");
    evening("Saturday");
    expect(
      screen.getByText(`Only 9 hours of rest between Saturday and Sunday. ${usual}`),
    ).toBeVisible();

    click("Rotation");
    count("Days on", "1");
    count("Nights on", "1");
    count("Days off", "0");
    typeTime("Day hours: start", "07:00");

    expect(screen.getByText(`No rest between Day 2 and Day 1. ${usual}`)).toBeVisible();
  });

  /**
   * @given A cycle of one day with little rest after itself.
   * @when It is typed.
   * @then The rest is said for the Shift, not between a day and itself.
   */
  it("says a one-day cycle's rest for the Shift", async () => {
    await openNew();
    click("Rotation");
    count("Days on", "1");
    count("Days off", "0");
    typeTime("Usual hours: start", "06:00");
    typeTime("Usual hours: end", "22:00");

    expect(screen.getByText(`Only 8 hours of rest between working days. ${usual}`)).toBeVisible();
  });

  /**
   * @given A saved Shift with short rest.
   * @when Someone who may change Shifts, and someone who may not, open it, and then the list.
   * @then Only the first is told, and the list says nothing.
   */
  it("tells on the page only those who may change Shifts", async () => {
    const late: ShiftDay = { kind: "onsite", periods: [{ start: "16:00", end: "00:00" }] };
    const items = [{ ...office, days: [late, normal, off, off, off, off, off] }];
    const notice = `Only 9 hours of rest between Sunday and Monday. ${usual}`;
    const path = `/company/shifts/${office.publicId}`;
    renderShifts({ path, items });
    expect(await screen.findByText(notice)).toBeVisible();
    cleanup();

    renderShifts({ path, items, permissions: ["company-shifts:read"] });
    await screen.findByRole("heading", { level: 1, name: "Office" });
    expect(screen.queryByText(notice)).not.toBeInTheDocument();
    cleanup();

    renderShifts({ items });
    await screen.findAllByText("Office");
    expect(screen.queryByText(notice)).not.toBeInTheDocument();
  });

  /**
   * @given The portal in Arabic.
   * @when A week with 9 hours of rest is typed.
   * @then The hours take the Arabic form for their number.
   */
  it("counts the hours of rest in Arabic", async () => {
    usePreferencesStore.setState({ locale: "ar" });
    await i18next.changeLanguage("ar");
    renderShifts({ path: "/company/shifts/new", items: [] });
    await screen.findByRole("button", { name: /^ليل/ });
    const what = i18next.t("organization:shifts.usualHours");

    typeTime(i18next.t("organization:shifts.periodStart", { what }), "22:00");
    typeTime(i18next.t("organization:shifts.periodEnd", { what }), "13:00");

    expect(screen.getByRole("status")).toHaveTextContent("9 ساعات راحة فقط بين أيام العمل.");
  });
});

describe("A day set by hand", () => {
  const edit = (day: string) => click(`Edit ${day}`, row(day));
  const done = (day: string) => click(`Done with ${day}`, row(day));

  /**
   * @given A day off switched on in a Rotation of days.
   * @when Nights are added over its number.
   * @then It stays a day shift.
   */
  it("keeps the hours it showed when it was switched on", async () => {
    await openRotation();
    edit("Day 5");
    click("Onsite", row("Day 5"));

    count("Nights on", "2");

    expect(within(row("Day 5")).getByText("09:00 to 17:00")).toBeVisible();
    expect(within(row("Day 6")).getByText("19:00 to 07:00, ends the next day")).toBeVisible();
    expect(screen.getByText("1 day changed by hand")).toBeVisible();
  });

  /**
   * @given A day given its own hours and another made remote.
   * @when The days on shrink below their numbers.
   * @then Both stay working as they were, and the rest follow.
   */
  it("keeps a day working when the pattern leaves it off", async () => {
    await openRotation();
    edit("Day 4");
    typeTime("Day 4: start", "10:00");
    typeTime("Day 4: end", "18:00");
    done("Day 4");
    edit("Day 3");
    click("Remote", row("Day 3"));
    done("Day 3");
    expect(screen.getByText("2 days changed by hand")).toBeVisible();

    count("Days on", "2");

    expect(within(row("Day 4")).getByText("10:00 to 18:00")).toBeVisible();
    expect(within(row("Day 3")).getByText("Remote")).toBeVisible();
    expect(within(row("Day 3")).getByText("09:00 to 17:00")).toBeVisible();
  });

  /**
   * @given A remote night.
   * @when The night hours change.
   * @then It follows them.
   */
  it("still follows the night hours when only its place was set", async () => {
    await openRotation();
    click("2 days, 2 nights, 4 off");
    edit("Day 3");
    click("Remote", row("Day 3"));
    done("Day 3");

    typeTime("Night hours: start", "20:00");

    expect(within(row("Day 3")).getByText("20:00 to 07:00, ends the next day")).toBeVisible();
    expect(within(row("Day 3")).getByText("Remote")).toBeVisible();
  });

  /**
   * @given A day given other hours.
   * @when The usual hours are typed back into it.
   * @then It is no longer counted and follows the usual hours again, in a cycle and in a week.
   */
  it("follows again once the usual hours are typed back", async () => {
    await openNew();
    edit("Monday");
    typeTime("Monday: start", "10:00");
    typeTime("Monday: start", "09:00");
    expect(
      within(row("Monday")).queryByRole("button", { name: "Use the usual hours" }),
    ).not.toBeInTheDocument();
    typeTime("Usual hours: start", "08:00");
    expect(within(row("Monday")).getByText("08:00 to 17:00")).toBeVisible();

    click("Rotation");
    edit("Day 1");
    typeTime("Day 1: start", "10:00");
    expect(screen.getByText("1 day changed by hand")).toBeVisible();
    typeTime("Day 1: start", "08:00");

    expect(screen.queryByText(/changed by hand/)).not.toBeInTheDocument();
  });
});

describe("Hours that run into the next day", () => {
  const advice =
    "These hours end at 10:00, after the next day starts at 09:00. Start at 10:00 or later.";

  /**
   * @given Usual hours from 09:00 and a second period ending the next morning.
   * @when They are typed.
   * @then What to do is said, once.
   */
  it("says once when to start instead", async () => {
    await openNew();
    typeTime("Usual hours: end", "12:00");
    click("Second period");
    typeTime("Usual hours: second start", "20:00");

    typeTime("Usual hours: second end", "10:00");

    expect(screen.getAllByText(advice)).toHaveLength(1);
  });
});

describe("The order of a Rotation's fields", () => {
  const follows = (first: HTMLElement, second: HTMLElement) =>
    Boolean(first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING);

  /**
   * @given A new Shift.
   * @when It repeats every week and then as a Rotation.
   * @then A week asks for hours first and a Rotation for its pattern first.
   */
  it("asks for the pattern above the hours", async () => {
    await openNew();
    const usual = () => screen.getByRole("combobox", { name: "Usual hours: start" });
    expect(follows(usual(), screen.getByRole("button", { name: "Sunday" }))).toBe(true);

    click("Rotation");

    expect(follows(screen.getByLabelText("Nights on"), usual())).toBe(true);
  });
});

describe("What the form must catch", () => {
  /**
   * @given A count of nights that is not a number.
   * @when The Shift is saved.
   * @then That box says so, takes focus and nothing is sent.
   */
  it("asks for a number of nights", async () => {
    const { network, save, name } = await openRotation();
    fireEvent.change(name, { target: { value: "Crew" } });
    count("Nights on", "two");

    fireEvent.click(save);

    expect(screen.getByLabelText("Nights on")).toHaveAccessibleDescription("Enter a number");
    expect(screen.getByText("Enter a number")).toHaveFocus();
    expect(network.count("POST /api/v1/company/shifts")).toBe(0);
  });

  /**
   * @given Night hours typed by hand.
   * @when The days and nights preset is chosen.
   * @then They stay, and the day hours are set.
   */
  it("keeps typed night hours through the mixed preset", async () => {
    await openRotation();
    count("Nights on", "1");
    typeTime("Night hours: start", "21:00");

    click("2 days, 2 nights, 4 off");

    expect(screen.getByRole("combobox", { name: "Night hours: start" })).toHaveValue("21:00");
    expect(screen.getByRole("combobox", { name: "Day hours: start" })).toHaveValue("07:00");
  });

  /**
   * @given A night made remote, night hours left unfinished, and then a pattern without nights.
   * @when The Shift is saved.
   * @then The night hours are still there, because that day works them, and say what is missing.
   */
  it("keeps the night hours in sight while a day works them", async () => {
    const { network, save, name } = await openRotation();
    fireEvent.change(name, { target: { value: "Crew" } });
    click("2 days, 2 nights, 4 off");
    click("Edit Day 3", row("Day 3"));
    click("Remote", row("Day 3"));
    typeTime("Night hours: end", "");
    click("4 on, 2 off");

    fireEvent.click(save);

    expect(screen.getByText("Enter both times.")).toHaveFocus();
    expect(network.count("POST /api/v1/company/shifts")).toBe(0);
    typeTime("Night hours: end", "07:00");
    fireEvent.click(save);
    await waitFor(() => expect(network.count("POST /api/v1/company/shifts")).toBe(1));
  });

  /**
   * @given A day of a Rotation made remote.
   * @when The days are looked at.
   * @then It counts as changed by hand.
   */
  it("counts a remote day as changed", async () => {
    await openRotation();
    click("Edit Day 1", row("Day 1"));

    click("Remote", row("Day 1"));

    expect(screen.getByText("1 day changed by hand")).toBeVisible();
  });

  /**
   * @given A short cycle and a long one.
   * @when A day is opened in each.
   * @then Only the long one, which scrolls by itself, brings the editor into view.
   */
  it("brings the editor of a long cycle into view", async () => {
    const seen: Element[] = [];
    const before = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = function scrollIntoView(this: Element) {
      seen.push(this);
    };
    try {
      await openRotation();
      click("Edit Day 1", row("Day 1"));
      expect(seen).toHaveLength(0);

      count("Days on", "20");
      click("Edit Day 18", row("Day 18"));

      expect(seen).toHaveLength(1);
      expect(seen[0]).toContainElement(screen.getByRole("combobox", { name: "Day 18: start" }));
    } finally {
      Element.prototype.scrollIntoView = before;
    }
  });

  /**
   * @given A short rest, and another day with hours that overlap.
   * @when The week is looked at.
   * @then Rest is not advised on until the hours are right.
   */
  it("says nothing of rest while hours are wrong", async () => {
    await openNew();
    click("Edit Monday", row("Monday"));
    typeTime("Monday: start", "16:00");
    typeTime("Monday: end", "00:00");
    expect(screen.getByRole("status")).toHaveTextContent("9 hours of rest");
    click("Done with Monday", row("Monday"));

    click("Edit Wednesday", row("Wednesday"));
    click("Second period", row("Wednesday"));
    typeTime("Wednesday: second start", "10:00");

    expect(screen.queryByText(/of rest/)).not.toBeInTheDocument();
    expect(screen.queryByText("Short rest")).not.toBeInTheDocument();
  });

  /**
   * @given Two nights in a week that each end as the next day starts.
   * @when The week is looked at.
   * @then One sentence names both, with no capital in the middle.
   */
  it("names two days without rest in one sentence", async () => {
    await openNew();
    for (const day of ["Sunday", "Tuesday"]) {
      click(`Edit ${day}`, row(day));
      typeTime(`${day}: start`, "19:00");
      typeTime(`${day}: end`, "09:00");
    }

    expect(screen.getByRole("status")).toHaveTextContent(
      "No rest between Sunday and Monday, and between Tuesday and Wednesday. 11 hours or more is usual.",
    );
  });
});

const morning: Shift = { ...office, name: "Morning", secondName: "الصباحية" };

async function inArabic() {
  usePreferencesStore.setState({ locale: "ar" });
  await i18next.changeLanguage("ar");
}

async function openRename(name = "Rename Office") {
  const [rename] = await screen.findAllByRole("button", { name });
  await waitFor(() => expect(rename).toBeEnabled());
  fireEvent.click(rename as HTMLElement);
  return screen.getByRole("dialog");
}

const sentShift = (network: ReturnType<typeof renderShifts>["network"]) =>
  network.calls.find((call) => call.key === "POST /api/v1/company/shifts")?.input;

describe("A Shift's second name", () => {
  /**
   * @given The new Shift screen.
   * @when A name and its Arabic name are typed and Enter is pressed in the second.
   * @then Both names are sent, trimmed.
   */
  it("is sent with a new Shift", async () => {
    const { network, name } = await openNew();
    network.on("POST /api/v1/company/shifts", () => ({ status: 201, body: morning }));

    fireEvent.change(name, { target: { value: "Morning" } });
    click("Add Arabic name");
    const second = await screen.findByLabelText("Arabic name (optional)");
    fireEvent.change(second, { target: { value: " الصباحية " } });
    expect(fireEvent.keyDown(second, { key: "Enter" })).toBe(true);
    fireEvent.submit(screen.getByRole("form", { name: "New shift" }));

    await waitFor(() => expect(network.count("POST /api/v1/company/shifts")).toBe(1));
    expect(sentShift(network)).toMatchObject({ body: { name: "Morning", secondName: "الصباحية" } });
  });

  /**
   * @given An Arabic reader on the new Shift screen.
   * @when An Arabic name and its English name are saved.
   * @then The second field asks for English, and both names are sent.
   */
  it("is asked for in English of an Arabic name", async () => {
    await inArabic();
    const { network } = renderShifts({ path: "/company/shifts/new", items: [] });
    network.on("POST /api/v1/company/shifts", () => ({ status: 201, body: morning }));
    const save = await screen.findByRole("button", { name: "حفظ الوردية" });
    await waitFor(() => expect(save).toBeEnabled());

    fireEvent.change(screen.getByLabelText("اسم الوردية"), { target: { value: "الصباحية" } });
    click("إضافة الاسم الإنجليزي");
    fireEvent.change(await screen.findByLabelText("الاسم الإنجليزي (اختياري)"), {
      target: { value: "Morning" },
    });
    fireEvent.click(save);

    await waitFor(() => expect(network.count("POST /api/v1/company/shifts")).toBe(1));
    expect(sentShift(network)).toMatchObject({ body: { name: "الصباحية", secondName: "Morning" } });
  });

  /**
   * @given A second name another Shift already has.
   * @when A new Shift is saved with it.
   * @then The second field is marked and takes focus.
   */
  it("is marked when it is already taken", async () => {
    const { network } = renderShifts({ path: "/company/shifts/new", items: [morning] });
    network.on("POST /api/v1/company/shifts", () => ({ status: 409, body: problemBody(409) }));
    const save = await screen.findByRole("button", { name: "Save shift" });
    await waitFor(() => expect(save).toBeEnabled());

    fireEvent.change(screen.getByLabelText("Shift name"), { target: { value: "Early" } });
    click("Add Arabic name");
    const second = await screen.findByLabelText("Arabic name (optional)");
    fireEvent.change(second, { target: { value: "الصباحية" } });
    fireEvent.click(save);

    expect(await screen.findByText("A shift with this name already exists.")).toBeVisible();
    await waitFor(() => expect(second).toHaveAttribute("aria-invalid", "true"));
    await waitFor(() => expect(second).toHaveFocus());
    expect(screen.getByLabelText("Shift name")).not.toHaveAttribute("aria-invalid", "true");
  });

  /**
   * @given A server that refuses the second name.
   * @when A new Shift is saved.
   * @then The second field says so and takes focus.
   */
  it("shows the server's refusal at the second field", async () => {
    const { network, save, name } = await openNew();
    network.on("POST /api/v1/company/shifts", () => ({
      status: 400,
      body: problemBody(400, { invalidParams: ["/secondName"] }),
    }));

    fireEvent.change(name, { target: { value: "Morning" } });
    click("Add Arabic name");
    const second = await screen.findByLabelText("Arabic name (optional)");
    fireEvent.change(second, { target: { value: "الصباحية" } });
    fireEvent.click(save);

    expect(await screen.findByText("This name was not accepted.")).toBeVisible();
    await waitFor(() => expect(second).toHaveFocus());
    expect(name).not.toHaveAttribute("aria-invalid", "true");
  });

  /**
   * @given Two names typed in the same language.
   * @when The Shift is saved.
   * @then The second field says which language it wants and nothing is sent.
   */
  it("must be in the other language", async () => {
    const { network, save, name } = await openNew();

    fireEvent.change(name, { target: { value: "Morning" } });
    click("Add Arabic name");
    const second = await screen.findByLabelText("Arabic name (optional)");
    fireEvent.change(second, { target: { value: "Early" } });
    fireEvent.click(save);

    expect(
      await screen.findByText("Use Arabic letters here. The name above is already in English."),
    ).toBeVisible();
    expect(network.count("POST /api/v1/company/shifts")).toBe(0);
  });

  /**
   * @given A Shift with or without a second name.
   * @when The second name is set, changed or cleared in the rename dialog.
   * @then Only the second name is sent, as null when cleared.
   */
  it.each([
    ["set", office, "المكتب", "المكتب"],
    ["changed", { ...office, secondName: "المكتب" }, "الإدارة", "الإدارة"],
    ["cleared", { ...office, secondName: "المكتب" }, "", null],
  ])("is %s on rename", async (_, shift, typed, sent) => {
    const { network } = renderShifts({ items: [shift] });
    const key = "PATCH /api/v1/company/shifts/{shiftPublicId}";
    network.on(key, (input) => {
      expect(input).toStrictEqual({
        params: { shiftPublicId: office.publicId },
        body: { secondName: sent },
      });
      return { status: 200, body: { ...shift, secondName: sent } };
    });

    const dialog = await openRename();
    if (!shift.secondName) fireEvent.click(within(dialog).getByText("Add Arabic name"));
    const second = await within(dialog).findByLabelText("Arabic name (optional)");
    fireEvent.change(second, { target: { value: typed } });
    click("Save name", dialog);

    expect(await screen.findByText("Shift renamed.")).toBeVisible();
    expect(network.count(key)).toBe(1);
  });

  /**
   * @given A rename refused for the second name, as taken or as not accepted.
   * @when It is saved.
   * @then The second field is marked, says why and takes focus.
   */
  it.each([
    [409, {}, "A shift with this name already exists."],
    [400, { invalidParams: ["/secondName"] }, "This name was not accepted."],
  ])("keeps a rename refused with %i at the second field", async (status, extra, message) => {
    const nights: Shift = {
      ...office,
      publicId: "c0d67fb0-9562-4d94-a6d4-dce8e3ac17b6",
      name: "Nights",
      secondName: "الليلية",
    };
    const { network } = renderShifts({ items: [office, nights] });
    network.on("PATCH /api/v1/company/shifts/{shiftPublicId}", () => ({
      status,
      body: problemBody(status, extra),
    }));

    const dialog = await openRename();
    fireEvent.click(within(dialog).getByText("Add Arabic name"));
    const second = await within(dialog).findByLabelText("Arabic name (optional)");
    fireEvent.change(second, { target: { value: "الليلية" } });
    click("Save name", dialog);

    expect(await within(dialog).findByText(message)).toBeVisible();
    await waitFor(() => expect(second).toHaveFocus());
    expect(second).toHaveAttribute("aria-invalid", "true");
    expect(second).toHaveValue("الليلية");
  });

  /**
   * @given A Shift named in English and Arabic.
   * @when The list is read in each language.
   * @then The row and its buttons use the reader's name.
   */
  it.each([
    ["en", "Morning", "Rename Morning", "Delete Morning"],
    ["ar", "الصباحية", "إعادة تسمية الصباحية", "حذف الصباحية"],
  ] as const)("names a row in %s", async (locale, name, rename, remove) => {
    if (locale === "ar") await inArabic();
    renderShifts({ items: [morning] });

    expect(await screen.findAllByRole("link", { name })).not.toHaveLength(0);
    expect(screen.getAllByRole("button", { name: rename })).not.toHaveLength(0);
    expect(screen.getAllByRole("button", { name: remove })).not.toHaveLength(0);
  });

  /**
   * @given A Shift named in English and Arabic.
   * @when Its page is read in each language.
   * @then The heading is the reader's name.
   */
  it.each([
    ["en", "Morning"],
    ["ar", "الصباحية"],
  ] as const)("heads the page in %s", async (locale, name) => {
    if (locale === "ar") await inArabic();
    renderShifts({ path: `/company/shifts/${office.publicId}`, items: [morning] });

    expect(await screen.findByRole("heading", { level: 1, name })).toBeVisible();
  });
  /**
   * @given A server that refuses the name.
   * @when A rename is saved.
   * @then The name field says so and takes focus.
   */
  it("shows the server's refusal of a new name at the name field", async () => {
    const { network } = renderShifts();
    network.on("PATCH /api/v1/company/shifts/{shiftPublicId}", () => ({
      status: 400,
      body: problemBody(400, { invalidParams: ["/name"] }),
    }));

    const dialog = await openRename();
    const name = within(dialog).getByLabelText("Shift name");
    fireEvent.change(name, { target: { value: "Desk" } });
    click("Save name", dialog);

    expect(await within(dialog).findByText("This name was not accepted.")).toBeVisible();
    await waitFor(() => expect(name).toHaveFocus());
  });

  /**
   * @given Someone else gave the Shift a second name after the rename dialog opened.
   * @when The save is refused.
   * @then The dialog shows their second name.
   */
  it("reads the Shift again for an open rename", async () => {
    const items = [office];
    const { network } = renderShifts({ items });
    network.on("PATCH /api/v1/company/shifts/{shiftPublicId}", () => {
      items[0] = { ...office, secondName: "المكتب" };
      return { status: 422, body: problemBody(422) };
    });

    const dialog = await openRename();
    fireEvent.change(within(dialog).getByLabelText("Shift name"), { target: { value: "Desk" } });
    click("Save name", dialog);

    expect(await within(dialog).findByLabelText("Arabic name (optional)")).toHaveValue("المكتب");
  });

  /**
   * @given Shifts whose Arabic names sort the other way from their English ones.
   * @when The list is read in Arabic.
   * @then The rows follow the Arabic names.
   */
  it("sorts the list by the name shown", async () => {
    await inArabic();
    renderShifts({
      items: [
        { ...office, name: "Alpha", secondName: "ياسمين" },
        {
          ...office,
          publicId: "c0d67fb0-9562-4d94-a6d4-dce8e3ac17b6",
          name: "Beta",
          secondName: "أرز",
        },
      ],
    });

    const links = await screen.findAllByRole("link", { name: /ياسمين|أرز/ });
    expect([...new Set(links.map((link) => link.textContent))]).toEqual(["أرز", "ياسمين"]);
  });

  /**
   * @given An Arabic reader and a Shift with both names.
   * @when They ask to delete it.
   * @then The question uses the Arabic name.
   */
  it("asks about deleting in the reader's language", async () => {
    await inArabic();
    renderShifts({ items: [morning] });
    const [remove] = await screen.findAllByRole("button", { name: "حذف الصباحية" });
    await waitFor(() => expect(remove).toBeEnabled());
    fireEvent.click(remove as HTMLElement);

    expect(
      within(screen.getByRole("dialog")).getByText("هل تريد حذف الصباحية؟ لا يمكن التراجع عن ذلك."),
    ).toBeVisible();
  });

  /**
   * @given An Arabic reader and a Shift with both names.
   * @when Its page is read.
   * @then The label of its hours uses the Arabic name.
   */
  it("labels the hours in the reader's language", async () => {
    await inArabic();
    renderShifts({ path: `/company/shifts/${office.publicId}`, items: [morning] });

    expect(await screen.findByRole("list", { name: "أسبوع الصباحية" })).toBeVisible();
  });
});
