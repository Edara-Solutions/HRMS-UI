import { afterEach, describe, expect, it, setSystemTime, spyOn } from "bun:test";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

import { companyShiftsQuery } from "@/features/company-shifts";
import { useCompanySession } from "@/shared/auth";
import { usePreferencesStore } from "@/shared/config";
import { i18next } from "@/shared/i18n";
import { addDays } from "@/shared/lib/date-edge";

import { companySessionFixture } from "../../../../test/audience-fixtures";
import { clash } from "../../../../test/clash-fixtures";
import { accessPolicyBody } from "../../../../test/company-organization-fixtures";
import { problemBody } from "../../../../test/operation-fakes";
import { operationNetwork } from "../../../../test/operation-request-mock";
import {
  hoursList,
  off,
  officeWeek,
  ramadan,
  storedHours,
  usual,
  withRamadan,
  work,
} from "../../../../test/shift-hours-fixtures";
import type { Shift } from "../api/company-shifts";
import { hoursPreviewQuery, shiftHoursQuery } from "../api/shift-hours";
import type { HoursList } from "../model/hours-over-time";
import { ShiftPage } from "./shift-page";
import { ShiftsPage } from "./shifts-page";

window.scrollTo = () => {};

const at = "2026-04-01T00:00:00.000Z";
const office: Shift = {
  publicId: "a0d67fb0-9562-4d94-a6d4-dce8e3ac17b6",
  name: "Office",
  nameLanguage: "en",
  secondName: null,
  repeats: "week",
  days: usual.days,
  worksOnHolidays: false,
  startsOn: "2026-12-01",
  nextChangeOn: "2027-02-08",
  createdAt: at,
  updatedAt: at,
};
const all = ["company-access-policies:read", "company-shifts:read", "company-shifts:update"];
type Row = [string, string | null, string | null];
/** Periods as the server gives a preview: from the first hours on, the new set without an id. */
const periodsBody = (rows: Row[]) => ({
  status: 200 as const,
  body: {
    periods: rows.map(([startsOn, endsOn, hoursPublicId]) => ({ startsOn, endsOn, hoursPublicId })),
    employeesAffected: 0,
    notified: { employees: 0, managers: 0 },
  },
});
/** Lasting hours from today, the planned temporary change staying. */
const fromToday: Row[] = [
  ["2026-12-01", "2026-12-26", usual.publicId],
  ["2026-12-27", "2027-02-07", null],
  ["2027-02-08", "2027-03-09", ramadan.publicId],
  ["2027-03-10", null, null],
];
const temporary = (endsOn: string, after: string): Row[] => [
  ["2026-12-01", "2027-02-07", usual.publicId],
  ["2027-02-08", endsOn, null],
  [after, null, usual.publicId],
];
const refusal = (...invalidParams: string[]) => ({
  status: 422 as const,
  body: { ...problemBody(422), invalidParams },
});
const conflict = () => ({ status: 409 as const, body: problemBody(409) });
/** A request whose answer comes when the test says. */
function held<Answer>() {
  let answer: (value: Answer) => void = () => {};
  const promise = new Promise<Answer>((resolve) => {
    answer = resolve;
  });
  return { promise, answer };
}

const HOURS = "GET /api/v1/company/shifts/{shiftPublicId}/hours";
const PREVIEW = "POST /api/v1/company/shifts/{shiftPublicId}/hours/preview";
const SAVE = "POST /api/v1/company/shifts/{shiftPublicId}/hours";
const CANCEL = "POST /api/v1/company/shifts/{shiftPublicId}/hours/{hoursPublicId}/cancel";

interface Setup {
  path?: string;
  list?: HoursList;
  permissions?: string[];
  shift?: Shift;
  timeZone?: string;
}

function renderShift(setup: Setup = {}) {
  const { path, list = withRamadan, permissions = all, shift = office, timeZone = "UTC" } = setup;
  setSystemTime(new Date("2026-12-27T09:00:00Z"));
  operationNetwork.install();
  const network = operationNetwork.current;
  network.on("GET /api/v1/company/shifts", () => ({ status: 200, body: { items: [shift] } }));
  network.on("GET /api/v1/company/shifts/{shiftPublicId}", () => ({ status: 200, body: shift }));
  network.on("GET /api/v1/company/shifts/{shiftPublicId}/hours", () => ({
    status: 200,
    body: list,
  }));
  network.on(PREVIEW, () => periodsBody(fromToday));
  network.on("GET /api/v1/company/access-policy", () => ({
    status: 200,
    body: accessPolicyBody("NORMAL"),
  }));
  useCompanySession
    .getState()
    .setSession(companySessionFixture({ permissions, companyTimeZone: timeZone }));

  const root = createRootRoute();
  const page = (routePath: string, component: () => React.ReactNode) =>
    createRoute({ getParentRoute: () => root, path: routePath, component });
  function One() {
    return <ShiftPage publicId={shift.publicId} />;
  }
  const router = createRouter({
    routeTree: root.addChildren([
      page("/company/shifts", ShiftsPage),
      page("/company/shifts/$publicId", One),
    ]),
    history: createMemoryHistory({
      initialEntries: [path ?? `/company/shifts/${shift.publicId}`],
    }),
  });
  const queries = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queries}>
      {/* This test's routes are not the app's registered ones, which the prop is typed to. */}
      <RouterProvider router={router as never} />
    </QueryClientProvider>,
  );
  return { network, router, queries };
}

const click = (name: string | RegExp, scope: HTMLElement = document.body) =>
  fireEvent.click(within(scope).getByRole("button", { name }));
const row = (day: string) => screen.getByRole("listitem", { name: day });
const periods = () => screen.getByRole("list", { name: "Hours over time" });

function typeTime(label: string, value: string) {
  const box = screen.getByRole("combobox", { name: label });
  fireEvent.change(box, { target: { value } });
  fireEvent.blur(box);
}

async function openForm(setup?: Setup) {
  const app = renderShift(setup);
  const change = await screen.findByRole("button", { name: "Change hours" });
  await waitFor(() => expect(change).toBeEnabled());
  fireEvent.click(change);
  return app;
}

/** Picks a day of 2027 in the named date field, `months` after the month it opens on. */
async function pickDate(label: string, months: number, day: RegExp) {
  click(label);
  const dialog = screen.getByRole("dialog");
  for (let month = 0; month < months; month += 1) click("Next month", dialog);
  click(day, dialog);
  click("Apply date", dialog);
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
}

const happens = () => screen.getByRole("region", { name: "What will happen" });
const says = (text: string) => waitFor(() => expect(happens()).toHaveTextContent(text), later);
const focused = (text: string) =>
  waitFor(() => expect(screen.getByText(text)).toHaveFocus(), later);
const save = () => click("Save hours");
function saving(network: ReturnType<typeof renderShift>["network"]) {
  const sent: unknown[] = [];
  network.on(SAVE, (input) => {
    sent.push(input);
    return { status: 201, body: usual };
  });
  return sent;
}
/** The preview is asked a moment after the last edit. */
const later = { timeout: 3000 };
/** The hours after someone else planned 08:00 to 16:00 from today. */
function theirsToday() {
  const theirs = storedHours(5, {
    startsOn: "2026-12-27",
    days: officeWeek(work("08:00", "16:00")),
  });
  return {
    status: 200 as const,
    body: hoursList(
      [usual, theirs, ramadan],
      [
        ["2026-12-01", "2026-12-26", usual],
        ["2026-12-27", "2027-02-07", theirs],
        ["2027-02-08", "2027-03-09", ramadan],
        ["2027-03-10", null, theirs],
      ],
    ),
  };
}
/** Reads the hours again a moment later, as the page does when it comes back. */
function rereadHours(queries: QueryClient) {
  setSystemTime(new Date("2026-12-27T09:00:05Z"));
  const { queryKey } = shiftHoursQuery("e4827627-311b-4fe2-a73d-387967af596f", office.publicId);
  return queries.invalidateQueries({ queryKey });
}

afterEach(async () => {
  cleanup();
  setSystemTime();
  useCompanySession.getState().clearSession();
  usePreferencesStore.setState({ locale: "en", clock: "24h" });
  await i18next.changeLanguage("en");
});

describe("Hours over time", () => {
  /**
   * @given A Shift with a temporary change planned.
   * @when Its page is opened and the planned period is chosen.
   * @then Each period has its dates, hours and state in words, and the chosen week shows.
   */
  it("lists the periods and shows the week of the chosen one", async () => {
    renderShift();
    await screen.findByRole("button", { name: /^From today to 7 Feb 2027/ });

    const items = within(periods()).getAllByRole("button");
    expect(items.map((item) => item.getAttribute("aria-pressed"))).toEqual([
      "true",
      "false",
      "false",
    ]);
    expect(items[0]).toHaveTextContent("Sunday to Thursday 09:00 to 17:00");
    expect(items[0]).toHaveTextContent("Active");
    expect(items[0]).toHaveTextContent("Shown below");
    expect(items[1]).toHaveTextContent("8 Feb 2027 to 9 Mar 2027");
    expect(items[1]).toHaveTextContent("Scheduled");
    expect(items[2]).toHaveTextContent("From 10 Mar 2027");
    expect(items[2]).toHaveTextContent("Comes back");
    expect(within(row("Sunday")).getByText("09:00 to 17:00")).toBeVisible();

    fireEvent.click(items[1] ?? document.body);

    expect(within(row("Sunday")).getByText("10:00 to 15:00")).toBeVisible();
    expect(items[1]).toHaveTextContent("Shown below");
  });

  /**
   * @given Lasting hours that a temporary change covers from their first day.
   * @when The page is opened.
   * @then Where they are still to come they are not called active.
   */
  it("never calls hours that have not started active", async () => {
    const first = storedHours(1, { startsOn: "2026-11-01" });
    const next = storedHours(3, { startsOn: "2026-12-20" });
    const cover = storedHours(4, { startsOn: "2026-12-20", endsOn: "2027-01-05" });
    renderShift({
      list: hoursList(
        [first, next, cover],
        [
          ["2026-11-01", "2026-12-19", first],
          ["2026-12-20", "2027-01-05", cover],
          ["2027-01-06", null, next],
        ],
      ),
    });

    const follows = await screen.findByRole("button", { name: /^From 6 Jan 2027/ });

    expect(follows).toHaveTextContent("Planned to follow");
    expect(follows).not.toHaveTextContent("Active");
  });

  /**
   * @given Hours that ended and a change that was cancelled.
   * @when Past hours are asked for.
   * @then They show with those words, and cannot be changed or cancelled.
   */
  it("keeps past and cancelled hours behind a button", async () => {
    const ended = storedHours(3, { startsOn: "2026-10-01", state: "ENDED" });
    const dropped = storedHours(4, {
      startsOn: "2027-05-01",
      state: "CANCELLED",
      cancelledAt: at,
      days: officeWeek(work("11:00", "12:00")),
    });
    renderShift({
      list: hoursList(
        [ended, usual, dropped],
        [
          ["2026-10-01", "2026-11-30", ended],
          ["2026-12-01", null, usual],
        ],
      ),
    });
    await screen.findByRole("button", { name: /^From today/ });
    expect(screen.queryByText("Ended")).not.toBeInTheDocument();

    click("Show past hours");

    const past = screen.getByRole("list", { name: "Past hours" });
    expect(past).toHaveTextContent("Ended");
    expect(past).toHaveTextContent("Cancelled");
    click(/11:00 to 12:00/, past);
    expect(within(row("Sunday")).getByText("11:00 to 12:00")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Cancel this change" })).not.toBeInTheDocument();
  });

  /**
   * @given Someone who may read Shifts but not change them.
   * @when A planned period is chosen.
   * @then The hours over time show without any action.
   */
  it("shows no action to someone who may only read", async () => {
    renderShift({ permissions: ["company-access-policies:read", "company-shifts:read"] });
    const planned = await screen.findByRole("button", { name: /^8 Feb 2027/ });

    fireEvent.click(planned);

    expect(screen.queryByRole("button", { name: "Change hours" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Cancel this change" })).not.toBeInTheDocument();
  });

  /**
   * @given A Shift whose hours will change.
   * @when The list is opened.
   * @then It says from when.
   */
  it("says the next change in the list", async () => {
    renderShift({ path: "/company/shifts" });

    expect(await screen.findAllByText("Next change: 8 Feb 2027")).not.toHaveLength(0);
  });
});

describe("Changing hours", () => {
  /**
   * @given The change form, filled with today's hours.
   * @when The end is typed earlier.
   * @then The dates that change are said, the change is saved and everything is read again.
   */
  it("says what will change, saves and reads the hours again", async () => {
    const { network, queries } = await openForm();
    const sent = saving(network);
    const list = companyShiftsQuery("e4827627-311b-4fe2-a73d-387967af596f").queryKey;
    queries.setQueryData(list, { items: [office] });
    expect(screen.getByRole("button", { name: "Today" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.queryByLabelText("Shift name")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Every week" })).not.toBeInTheDocument();

    typeTime("Usual hours: end", "15:00");

    await says(
      "From today to 7 Feb 2027: Sunday to Thursday: 09:00 to 15:00 instead of 09:00 to 17:00.",
    );
    expect(happens()).toHaveTextContent(
      "From 10 Mar 2027: Sunday to Thursday: 09:00 to 15:00 instead of 09:00 to 17:00.",
    );
    expect(happens()).not.toHaveTextContent("8 Feb");
    const reads = network.count(HOURS);
    const shiftReads = network.count("GET /api/v1/company/shifts/{shiftPublicId}");
    save();

    await focused("Hours saved.");
    expect(sent).toEqual([
      {
        params: { shiftPublicId: office.publicId },
        body: {
          startsOn: "2026-12-27",
          days: officeWeek(work("09:00", "15:00")),
          worksOnHolidays: false,
        },
      },
    ]);
    expect(network.count(HOURS)).toBeGreaterThan(reads);
    expect(network.count("GET /api/v1/company/shifts/{shiftPublicId}")).toBeGreaterThan(shiftReads);
    expect(queries.getQueryState(list)?.isInvalidated).toBe(true);
    expect(screen.queryByRole("button", { name: "Save hours" })).not.toBeInTheDocument();
  });

  /**
   * @given A planned temporary change.
   * @when Its first day is chosen for a while and an earlier last day is saved.
   * @then The form takes that day's hours, only the dates given back are said and the last day
   * is sent.
   */
  it("shortens a planned temporary change", async () => {
    const { network } = await openForm();
    const sent = saving(network);
    network.on(PREVIEW, () => periodsBody(temporary("2027-02-28", "2027-03-01")));
    click("Only for a while");

    await pickDate("From date", 2, /^Monday,? 8 February 2027$/);
    expect(screen.getByRole("combobox", { name: "Usual hours: start" })).toHaveValue("10:00");
    await pickDate("To date", 0, /^Sunday,? 28 February 2027$/);

    await says(
      "1 Mar 2027 to 9 Mar 2027: Sunday to Thursday: 09:00 to 17:00 instead of 10:00 to 15:00.",
    );
    expect(within(happens()).getAllByRole("listitem")).toHaveLength(1);
    save();
    await focused("Hours saved.");
    expect(sent).toMatchObject([{ body: { startsOn: "2027-02-08", endsOn: "2027-02-28" } }]);
  });

  /**
   * @given A planned temporary change.
   * @when It is given a later last day.
   * @then Only the added dates are said, and both dates are sent.
   */
  it("lengthens a planned temporary change", async () => {
    const { network } = await openForm();
    const sent = saving(network);
    network.on(PREVIEW, () => periodsBody(temporary("2027-03-20", "2027-03-21")));
    click("Only for a while");
    await pickDate("From date", 2, /^Monday,? 8 February 2027$/);

    await pickDate("To date", 1, /^Saturday,? 20 March 2027$/);

    await says(
      "10 Mar 2027 to 20 Mar 2027: Sunday to Thursday: 10:00 to 15:00 instead of 09:00 to 17:00.",
    );
    expect(within(happens()).getAllByRole("listitem")).toHaveLength(1);
    save();
    await focused("Hours saved.");
    expect(sent).toMatchObject([
      {
        body: {
          startsOn: "2027-02-08",
          endsOn: "2027-03-20",
          days: officeWeek(work("10:00", "15:00")),
        },
      },
    ]);
  });

  /**
   * @given The change form.
   * @when Only "Works on holidays" is turned on.
   * @then The dates say so and nothing about the days.
   */
  it("says a change of holidays only", async () => {
    await openForm();

    fireEvent.click(screen.getByRole("checkbox", { name: "Works on holidays" }));

    await says("From today to 7 Feb 2027: The shift works on holidays.");
    expect(happens()).not.toHaveTextContent("Sunday");
  });

  /**
   * @given Hours that work on holidays.
   * @when "Works on holidays" is turned off.
   * @then The dates say that the Shift no longer does.
   */
  it("says that holidays are no longer worked", async () => {
    const holidays = storedHours(1, { worksOnHolidays: true });
    const { network } = await openForm({
      list: hoursList([holidays], [["2026-12-01", null, holidays]]),
    });

    network.on(PREVIEW, () =>
      periodsBody([
        ["2026-12-01", "2026-12-26", holidays.publicId],
        ["2026-12-27", null, null],
      ]),
    );

    fireEvent.click(screen.getByRole("checkbox", { name: "Works on holidays" }));

    await says("The shift no longer works on holidays.");
  });

  /**
   * @given A preview in which the planned change no longer appears.
   * @when The hours are typed.
   * @then The planned change is named as not happening.
   */
  it("names a planned change that will not happen", async () => {
    const { network } = await openForm();
    network.on(PREVIEW, () =>
      periodsBody([
        ["2026-12-01", "2026-12-26", usual.publicId],
        ["2026-12-27", null, null],
      ]),
    );

    typeTime("Usual hours: end", "15:00");

    await says("The change planned from 8 Feb 2027 will no longer happen.");
  });

  /**
   * @given A change that differs on many separate stretches of dates.
   * @when The hours are typed.
   * @then The first four are said, and the others open on request.
   */
  it("opens the stretches past the fourth", async () => {
    const { network } = await openForm();
    // New hours for the first half of each of six months, the usual ones for the rest.
    const months = ["04", "05", "06", "07", "08", "09"];
    const halves = months.flatMap((month, index): Row[] => {
      const next = months[index + 1];
      return [
        [`2027-${month}-01`, `2027-${month}-14`, null],
        [`2027-${month}-15`, next ? addDays(`2027-${next}-01`, -1) : null, usual.publicId],
      ];
    });
    const rows: Row[] = [
      ["2026-12-01", "2027-02-07", usual.publicId],
      ["2027-02-08", "2027-03-09", ramadan.publicId],
      ["2027-03-10", "2027-03-31", usual.publicId],
      ...halves,
    ];
    network.on(PREVIEW, () => periodsBody(rows));

    typeTime("Usual hours: end", "15:00");

    await says("Show 2 more");
    expect(within(happens()).getAllByRole("listitem")).toHaveLength(4);

    click("Show 2 more", happens());

    expect(within(happens()).getAllByRole("listitem")).toHaveLength(6);
    expect(screen.queryByRole("button", { name: "Show 2 more" })).not.toBeInTheDocument();
  });

  /**
   * @given A preview that has not answered.
   * @when The hours are typed again after an answer.
   * @then The old words are gone, it says it is working out and the box is busy.
   */
  it("never shows an old answer as the current one", async () => {
    const { network } = await openForm();
    typeTime("Usual hours: end", "15:00");
    await says("09:00 to 15:00 instead of");
    const answer = held<ReturnType<typeof periodsBody>>();
    network.on(PREVIEW, () => answer.promise);

    typeTime("Usual hours: end", "14:00");

    expect(happens()).toHaveTextContent("Working out what will change…");
    expect(happens()).not.toHaveTextContent("15:00");
    expect(happens()).toHaveAttribute("aria-busy", "true");
    await waitFor(() => expect(network.count(PREVIEW)).toBeGreaterThan(2), later);
    answer.answer(periodsBody(fromToday));
    await says("09:00 to 14:00 instead of");
    expect(happens()).toHaveAttribute("aria-busy", "false");
  });

  /**
   * @given The change form with nothing typed.
   * @when A date inside the planned change is chosen, then one is typed and the date moved.
   * @then The form takes that date's hours at first, and keeps what was typed after.
   */
  it("takes the hours of the start date until something is typed", async () => {
    await openForm();
    click("On a date");

    await pickDate("From date", 2, /^Monday,? 8 February 2027$/);
    expect(screen.getByRole("combobox", { name: "Usual hours: start" })).toHaveValue("10:00");
    typeTime("Usual hours: end", "14:00");
    await pickDate("From date", -0, /^Sunday,? 7 February 2027$/);

    expect(screen.getByRole("combobox", { name: "Usual hours: start" })).toHaveValue("10:00");
    expect(screen.getByRole("combobox", { name: "Usual hours: end" })).toHaveValue("14:00");
  });

  /**
   * @given A temporary change with its dates around the next planned one.
   * @when The server refuses it.
   * @then The last day says why.
   */
  it("says beside the last day that another change is inside", async () => {
    const { network } = await openForm();
    network.on(PREVIEW, conflict);
    network.on(SAVE, conflict);
    click("Only for a while");
    await pickDate("From date", 1, /^Monday,? 4 January 2027$/);
    await pickDate("To date", 1, /^Monday,? 15 February 2027$/);

    save();

    await focused("Another change starts on 8 Feb 2027, inside these dates.");
    expect(network.count(SAVE)).toBe(1);
    expect(happens()).toHaveTextContent("Fix what is marked to see this.");
  });

  /**
   * @given Night hours now, and early hours from a Monday.
   * @when They are saved and the server refuses the first day.
   * @then The change is sent, both days are named beside the date, and an edit clears it.
   */
  it("says where the old night runs into the new hours", async () => {
    const nights = storedHours(1, { days: officeWeek(work("22:00", "06:00")) });
    const { network } = await openForm({
      list: hoursList([nights], [["2026-12-01", null, nights]]),
    });
    network.on(PREVIEW, () => refusal("/startsOn"));
    network.on(SAVE, () => refusal("/startsOn"));
    click("On a date");
    await pickDate("From date", 1, /^Monday,? 4 January 2027$/);
    typeTime("Usual hours: start", "05:00");
    typeTime("Usual hours: end", "13:00");

    save();

    const problem =
      "The night of Sunday 3 Jan 2027 ends at 06:00, after Monday 4 Jan 2027 starts at 05:00. Start at 06:00 or later, or choose another date.";
    await focused(problem);
    expect(network.count(SAVE)).toBe(1);
    network.on(PREVIEW, () =>
      periodsBody([
        ["2026-12-01", "2027-01-03", nights.publicId],
        ["2027-01-04", null, null],
      ]),
    );
    typeTime("Usual hours: start", "07:00");
    expect(screen.queryByText(problem)).not.toBeInTheDocument();
    await says("instead of");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.queryByText("Check what you entered and try again.")).not.toBeInTheDocument();
  });

  /**
   * @given Early hours now, and night hours only until a Wednesday.
   * @when The preview refuses the last day.
   * @then It says the night has to end before the old hours come back, and saving stays open.
   */
  it("says where the last night runs into the hours coming back", async () => {
    const early = storedHours(1, { days: officeWeek(work("05:00", "13:00")) });
    const { network } = await openForm({
      list: hoursList([early], [["2026-12-01", null, early]]),
    });
    network.on(PREVIEW, () => refusal("/endsOn"));
    click("Only for a while");
    await pickDate("From date", 1, /^Sunday,? 3 January 2027$/);
    await pickDate("To date", 0, /^Wednesday,? 13 January 2027$/);

    typeTime("Usual hours: start", "22:00");
    typeTime("Usual hours: end", "06:00");

    const problem =
      "The night of Wednesday 13 Jan 2027 ends at 06:00, after Thursday 14 Jan 2027 starts at 05:00. End the night by 05:00, or choose another date.";
    await waitFor(() => expect(screen.getByText(problem)).toBeVisible(), later);
    expect(screen.getByRole("button", { name: "Save hours" })).toBeEnabled();
  });

  /**
   * @given A refusal about the days that no meeting of two sets explains.
   * @when The change is saved.
   * @then It says in general that a night runs into the next day.
   */
  it("words a clash it cannot place in general", async () => {
    const { network } = await openForm();
    network.on(SAVE, () => refusal("/days"));
    typeTime("Usual hours: end", "15:00");

    save();

    await focused(
      "A night runs into the next day's hours around this date. Choose another date or change the hours.",
    );
  });

  /**
   * @given Night hours now, and a preview of day hours from a Monday.
   * @when The hours are typed.
   * @then The short rest there is said calmly with both dates, and saving stays possible.
   */
  it("says short rest where the hours change", async () => {
    const nights = storedHours(1, { days: officeWeek(work("22:00", "06:00")) });
    const { network } = await openForm({
      list: hoursList([nights], [["2026-12-01", null, nights]]),
    });
    network.on(PREVIEW, () =>
      periodsBody([
        ["2026-12-01", "2027-01-03", nights.publicId],
        ["2027-01-04", null, null],
      ]),
    );
    click("On a date");
    await pickDate("From date", 1, /^Monday,? 4 January 2027$/);

    typeTime("Usual hours: start", "09:00");
    typeTime("Usual hours: end", "17:00");

    const rest = await screen.findByText(
      "Only 3 hours of rest between Sunday 3 Jan 2027 and Monday 4 Jan 2027. 11 hours or more is usual.",
      undefined,
      later,
    );
    expect(rest).toHaveAttribute("role", "status");
    expect(screen.getByRole("button", { name: "Save hours" })).toBeEnabled();
  });

  /**
   * @given The form as it was filled.
   * @when Nothing is changed.
   * @then It says that nothing changes.
   */
  it("says a change that changes nothing", async () => {
    await openForm();

    await says("Nothing changes: these hours already apply on these dates.");
  });

  /**
   * @given A date still to be chosen.
   * @when The box is read.
   * @then It asks for the dates, not for something marked.
   */
  it("asks for the dates while nothing is marked", async () => {
    await openForm();

    click("On a date");

    expect(happens()).toHaveTextContent("Choose the dates to see this.");
  });

  /**
   * @given A server that cannot say what a change does.
   * @when The hours are typed, it is tried again and then saved.
   * @then It says so with a retry, and the save is made.
   */
  it("still saves when what will happen cannot be read", async () => {
    const { network } = await openForm();
    const sent = saving(network);
    network.on(PREVIEW, conflict);
    typeTime("Usual hours: end", "15:00");
    await says("This could not be worked out. You can still save.");
    const asked = network.count(PREVIEW);

    click("Try again", happens());

    await waitFor(() => expect(network.count(PREVIEW)).toBeGreaterThan(asked), later);
    save();
    await focused("Hours saved.");
    expect(sent).toHaveLength(1);
  });

  /**
   * @given A save still under way.
   * @when The form is looked at.
   * @then Nothing in it can be changed, and Enter in a time box never saves.
   */
  it("locks the form while saving", async () => {
    const { network } = await openForm();
    const answer = held<{ status: number; body: unknown }>();
    network.on(SAVE, () => answer.promise);
    const box = screen.getByRole("combobox", { name: "Usual hours: end" });
    expect(fireEvent.keyDown(box, { key: "Enter" })).toBe(false);
    typeTime("Usual hours: end", "15:00");

    save();

    await waitFor(() => expect(box).toBeDisabled());
    answer.answer({ status: 201, body: usual });
    await focused("Hours saved.");
  });

  /**
   * @given Someone else planned a change while this one was typed.
   * @when Saving is refused.
   * @then The draft stays, the hours are read again and both are said.
   */
  it("keeps the draft and reads the hours again after a conflict", async () => {
    const { network } = await openForm();
    const other = storedHours(5, { startsOn: "2027-05-01", state: "SCHEDULED" });
    network.on(SAVE, () => {
      network.on(HOURS, () => ({
        status: 200,
        body: { ...withRamadan, items: [...withRamadan.items, other] },
      }));
      return conflict();
    });
    typeTime("Usual hours: end", "15:00");

    save();

    await focused("The hours were not saved. They have been loaded again; check them and save.");
    expect(screen.getByRole("combobox", { name: "Usual hours: end" })).toHaveValue("15:00");
    expect(screen.getByText("The planned hours changed while you were editing.")).toBeVisible();
  });

  /**
   * @given The form open.
   * @when The hours are read again with another change.
   * @then What will happen is asked anew.
   */
  it("asks again when the hours are read anew", async () => {
    const { network, queries } = await openForm();
    typeTime("Usual hours: end", "15:00");
    await says("09:00 to 15:00 instead of");
    const asked = network.count(PREVIEW);

    const { queryKey } = shiftHoursQuery("e4827627-311b-4fe2-a73d-387967af596f", office.publicId);
    setSystemTime(new Date("2026-12-27T09:00:05Z"));
    await queries.invalidateQueries({ queryKey });

    await waitFor(() => expect(network.count(PREVIEW)).toBeGreaterThan(asked), later);
  });

  /**
   * @given A save that fails for no field.
   * @when Focus moves on and the clock is switched.
   * @then It was said, and focus stays where it was put.
   */
  it("says a general failure once", async () => {
    const { network } = await openForm();
    network.on(SAVE, () => {
      throw new Error("lost");
    });
    typeTime("Usual hours: end", "15:00");
    save();
    await focused("It is not certain that this was saved. Check the list before trying again.");
    const elsewhere = screen.getByRole("button", { name: "Cancel" });
    elsewhere.focus();

    fireEvent.click(screen.getByRole("button", { name: "12-hour" }));

    expect(elsewhere).toHaveFocus();
  });

  /**
   * @given A day the server does not accept.
   * @when The change is saved.
   * @then That day says so.
   */
  it("shows a refused day on its row", async () => {
    const { network } = await openForm();
    network.on(SAVE, () => refusal("/days/1/periods/0"));
    typeTime("Usual hours: end", "15:00");

    save();

    expect(await within(row("Monday")).findByRole("alert")).toHaveTextContent(
      "These hours were not accepted.",
    );
  });

  /**
   * @given A Company whose day is already tomorrow, then a day that turns with the form open.
   * @when The change is saved.
   * @then It starts on the Company's day at the time of saving.
   */
  it("starts on the Company's day when saved", async () => {
    const { network } = await openForm({ timeZone: "Africa/Cairo" });
    const sent = saving(network);
    typeTime("Usual hours: end", "15:00");
    setSystemTime(new Date("2026-12-27T23:00:00Z"));

    save();

    await focused("Hours saved.");
    expect(sent).toMatchObject([{ body: { startsOn: "2026-12-28" } }]);
  });

  /**
   * @given Only a date chosen, nothing typed.
   * @when The list is opened from the link.
   * @then It asks before leaving.
   */
  it("counts a chosen date as unsaved", async () => {
    await openForm();
    click("On a date");

    fireEvent.click(screen.getByRole("link", { name: "All shifts" }));

    expect(await screen.findByRole("dialog")).toHaveTextContent("Leave without saving?");
  });

  /**
   * @given A change being typed.
   * @when The list is opened from the link.
   * @then It asks before leaving.
   */
  it("asks before leaving unsaved hours", async () => {
    const { router } = await openForm();
    typeTime("Usual hours: end", "15:00");

    fireEvent.click(screen.getByRole("link", { name: "All shifts" }));

    expect(await screen.findByRole("dialog")).toHaveTextContent("Leave without saving?");
    expect(router.state.location.pathname).toBe(`/company/shifts/${office.publicId}`);
  });

  /**
   * @given Someone else who planned hours from today while the form was open.
   * @when Hours are typed.
   * @then What will happen is compared with their hours, the page shows them and it is said.
   */
  it("shows hours another person planned on the same day", async () => {
    const { network } = await openForm();
    const theirs = storedHours(5, {
      startsOn: "2026-12-27",
      days: officeWeek(work("08:00", "16:00")),
    });
    network.on(HOURS, () => ({
      status: 200,
      body: hoursList(
        [usual, theirs, ramadan],
        [
          ["2026-12-01", "2026-12-26", usual],
          ["2026-12-27", "2027-02-07", theirs],
          ["2027-02-08", "2027-03-09", ramadan],
          ["2027-03-10", null, theirs],
        ],
      ),
    }));

    typeTime("Usual hours: end", "15:00");

    await says("Sunday to Thursday: 09:00 to 15:00 instead of 08:00 to 16:00.");
    expect(periods()).toHaveTextContent("08:00 to 16:00");
    expect(screen.getByText("The planned hours changed while you were editing.")).toBeVisible();
    expect(screen.getByRole("combobox", { name: "Usual hours: end" })).toHaveValue("15:00");
  });

  /**
   * @given Someone else who cancelled the planned change while the form was open.
   * @when Hours are typed.
   * @then The cancelled change is not spoken of, and it is said that the hours changed.
   */
  it("shows that another person cancelled a planned change", async () => {
    const { network } = await openForm();
    network.on(HOURS, () => ({ status: 200, body: cancelled() }));
    network.on(PREVIEW, () =>
      periodsBody([
        ["2026-12-01", "2026-12-26", usual.publicId],
        ["2026-12-27", null, null],
      ]),
    );

    typeTime("Usual hours: end", "15:00");

    await says("From today: Sunday to Thursday: 09:00 to 15:00 instead of 09:00 to 17:00.");
    expect(happens()).not.toHaveTextContent("8 Feb");
    expect(screen.getByText("The planned hours changed while you were editing.")).toBeVisible();
  });

  /**
   * @given Someone else who planned a day inside the dates being typed.
   * @when The preview refuses.
   * @then The last day names their day.
   */
  it("names the day another person planned inside the dates", async () => {
    const { network } = await openForm();
    const theirs = storedHours(5, { startsOn: "2027-01-11", state: "SCHEDULED" });
    network.on(HOURS, () => ({
      status: 200,
      body: hoursList(
        [usual, theirs, ramadan],
        [
          ["2026-12-01", "2027-01-10", usual],
          ["2027-01-11", null, theirs],
        ],
      ),
    }));
    network.on(PREVIEW, conflict);
    click("Only for a while");
    await pickDate("From date", 1, /^Monday,? 4 January 2027$/);
    await pickDate("To date", 1, /^Monday,? 15 February 2027$/);

    await waitFor(
      () =>
        expect(
          screen.getByText("Another change starts on 11 Jan 2027, inside these dates."),
        ).toBeVisible(),
      later,
    );
  });

  /**
   * @given A preview that names hours the hours read with it do not have.
   * @when Hours are typed.
   * @then It cannot be worked out, and trying again is offered.
   */
  it("offers another try for hours it does not know", async () => {
    const { network } = await openForm();
    network.on(PREVIEW, () =>
      periodsBody([["2026-12-01", null, "b0d67fb0-9562-4d94-a6d4-dce8e3ac17b9"]]),
    );

    typeTime("Usual hours: end", "15:00");

    await says("This could not be worked out. You can still save.");
    expect(within(happens()).getByRole("button", { name: "Try again" })).toBeEnabled();
  });

  /**
   * @given A preview that failed.
   * @when It is tried again.
   * @then It is asked once, the button keeps focus and the answer takes it.
   */
  it("tries again once and keeps focus", async () => {
    const { network } = await openForm();
    network.on(PREVIEW, conflict);
    typeTime("Usual hours: end", "15:00");
    await says("This could not be worked out.");
    const answer = held<ReturnType<typeof periodsBody>>();
    network.on(PREVIEW, () => answer.promise);
    const [asked, read] = [network.count(PREVIEW), network.count(HOURS)];
    const again = within(happens()).getByRole("button", { name: "Try again" });
    again.focus();

    fireEvent.click(again);
    await waitFor(() => expect(network.count(PREVIEW)).toBe(asked + 1));
    fireEvent.click(again);

    expect(again).toHaveFocus();
    answer.answer(periodsBody(fromToday));
    await says("instead of");
    expect(network.count(PREVIEW)).toBe(asked + 1);
    expect(network.count(HOURS)).toBe(read + 1);
    expect(within(happens()).getByRole("list")).toHaveFocus();
  });

  /**
   * @given A date the server does not accept and no night to explain it.
   * @when Saving is refused.
   * @then The date is said not to be accepted, without a word about nights.
   */
  it("says only that a date was not accepted when no night explains it", async () => {
    const { network } = await openForm();
    network.on(SAVE, () => refusal("/startsOn"));
    typeTime("Usual hours: end", "15:00");

    save();

    await focused("This date was not accepted.");
    expect(screen.queryByText(/night runs into/)).not.toBeInTheDocument();
  });

  /**
   * @given A Rotation whose date the server does not accept.
   * @when Saving is refused.
   * @then The date is said not to be accepted.
   */
  it("never words a Rotation's refused date as a night", async () => {
    const cycle = storedHours(1, { days: [work("22:00", "06:00"), work("07:00", "13:00"), off] });
    const { network } = await openForm({
      list: hoursList([cycle], [["2026-12-01", null, cycle]]),
      shift: { ...office, repeats: "rotation", days: cycle.days },
    });
    network.on(PREVIEW, () => refusal("/startsOn"));
    network.on(SAVE, () => refusal("/startsOn"));
    click("On a date");
    await pickDate("From date", 1, /^Monday,? 4 January 2027$/);

    save();

    await focused("This date was not accepted.");
    expect(screen.queryByText(/night/i, { selector: "[role=alert]" })).not.toBeInTheDocument();
  });

  /**
   * @given A clash between two sets that are both stored.
   * @when The days are refused.
   * @then Only another date is advised.
   */
  it("advises only another date when neither day is being typed", async () => {
    const nights = storedHours(1, { days: officeWeek(work("22:00", "06:00")) });
    const early = storedHours(2, {
      startsOn: "2027-02-08",
      state: "SCHEDULED",
      days: officeWeek(work("05:00", "13:00")),
    });
    const { network } = await openForm({
      list: hoursList(
        [nights, early],
        [
          ["2026-12-01", "2027-02-07", nights],
          ["2027-02-08", null, early],
        ],
      ),
    });
    network.on(PREVIEW, () => refusal("/days"));
    click("On a date");
    await pickDate("From date", 3, /^Monday,? 1 March 2027$/);

    typeTime("Usual hours: start", "10:00");

    const problem =
      "The night of Sunday 7 Feb 2027 ends at 06:00, after Monday 8 Feb 2027 starts at 05:00. Choose another date.";
    await waitFor(() => expect(screen.getByText(problem)).toBeVisible(), later);
  });

  /**
   * @given A temporary change of a Friday and a Saturday, both off.
   * @when The working days are typed differently.
   * @then No date has other hours, so nothing changes.
   */
  it("speaks only of days that the dates have", async () => {
    const { network } = await openForm();
    network.on(PREVIEW, () =>
      periodsBody([
        ["2026-12-01", "2027-01-07", usual.publicId],
        ["2027-01-08", "2027-01-09", null],
        ["2027-01-10", "2027-02-07", usual.publicId],
        ["2027-02-08", "2027-03-09", ramadan.publicId],
        ["2027-03-10", null, usual.publicId],
      ]),
    );

    typeTime("Usual hours: end", "15:00");

    await says("Nothing changes: these hours already apply on these dates.");
  });

  /**
   * @given A temporary change of a Monday and a Tuesday.
   * @when Its hours are typed.
   * @then Only those two days are named.
   */
  it("names only the days inside the dates", async () => {
    const { network } = await openForm();
    network.on(PREVIEW, () =>
      periodsBody([
        ["2026-12-01", "2027-01-03", usual.publicId],
        ["2027-01-04", "2027-01-05", null],
        ["2027-01-06", "2027-02-07", usual.publicId],
        ["2027-02-08", "2027-03-09", ramadan.publicId],
        ["2027-03-10", null, usual.publicId],
      ]),
    );

    typeTime("Usual hours: end", "15:00");

    await says("4 Jan 2027 to 5 Jan 2027: Monday, Tuesday: 09:00 to 15:00 instead of");
    expect(happens()).not.toHaveTextContent("Sunday");
  });

  /**
   * @given The change form.
   * @when Hours are typed.
   * @then The hours being replaced stay faintly behind.
   */
  it("draws the replaced hours faintly", async () => {
    await openForm();

    typeTime("Usual hours: end", "13:00");

    const faint = row("Sunday").querySelector<HTMLElement>("[data-before]");
    expect(Number.parseFloat(faint?.style.width ?? "")).toBeCloseTo(100 / 3);
  });

  /**
   * @given The form open as the Company's day ends.
   * @when The day turns while nothing is done.
   * @then What will happen is asked from the new day.
   */
  it("follows the Company's day while open", async () => {
    const timers = spyOn(globalThis, "setInterval");
    const { network } = await openForm({ timeZone: "Africa/Cairo" });
    const asked: unknown[] = [];
    network.on(PREVIEW, (input) => {
      asked.push(input);
      return periodsBody(fromToday);
    });
    const daily = timers.mock.calls.filter(([, every]) => every === 60_000);
    timers.mockRestore();
    setSystemTime(new Date("2026-12-27T23:00:00Z"));

    act(() => {
      for (const [turn] of daily) if (typeof turn === "function") turn();
    });

    await waitFor(
      () => expect(asked.at(-1)).toMatchObject({ body: { startsOn: "2026-12-28" } }),
      later,
    );
  });

  /**
   * @given Someone else who planned hours after the preview was shown.
   * @when The change is saved, and then saved again.
   * @then Nothing is sent the first time, the notice takes focus and the box is worked out anew.
   */
  it("sends nothing over another person's change until it has been seen", async () => {
    const { network } = await openForm();
    const sent = saving(network);
    typeTime("Usual hours: end", "15:00");
    await says("instead of 09:00 to 17:00.");
    network.on(HOURS, theirsToday);
    setSystemTime(new Date("2026-12-27T09:00:05Z"));

    save();

    await focused(
      "The planned hours changed while you were editing. Check what will happen, then save again.",
    );
    expect(sent).toEqual([]);
    expect(screen.getByText(/Check what will happen/).closest("fieldset")).toBeNull();
    await says("instead of 08:00 to 16:00.");

    save();

    await focused("Hours saved.");
    expect(sent).toHaveLength(1);
  });

  /**
   * @given Hours that cannot be read when saving.
   * @when The change is saved.
   * @then The form is locked during the read, nothing is sent and the failure is said.
   */
  it("sends nothing when the hours cannot be read before saving", async () => {
    const { network } = await openForm();
    const sent = saving(network);
    typeTime("Usual hours: end", "15:00");
    await says("instead of");
    const answer = held<void>();
    network.on(HOURS, async () => {
      await answer.promise;
      throw new Error("lost");
    });

    save();

    const box = screen.getByRole("combobox", { name: "Usual hours: end" });
    await waitFor(() => expect(box).toBeDisabled());
    answer.answer();
    await focused("The hours were not saved. Try again.");
    expect(sent).toEqual([]);
  });

  /**
   * @given The form with nothing typed.
   * @when Another person's change is read.
   * @then The form takes the new hours.
   */
  it("gives an untouched form another person's hours", async () => {
    const { network, queries } = await openForm();
    network.on(HOURS, theirsToday);

    await act(() => rereadHours(queries));

    await waitFor(() =>
      expect(screen.getByRole("combobox", { name: "Usual hours: end" })).toHaveValue("16:00"),
    );
  });

  /**
   * @given Hours that were typed.
   * @when Another person's change is read.
   * @then What was typed is kept.
   */
  it("keeps typed hours when another person changes them", async () => {
    const { network, queries } = await openForm();
    typeTime("Usual hours: end", "15:00");
    network.on(HOURS, theirsToday);

    await act(() => rereadHours(queries));

    await says("instead of 08:00 to 16:00.");
    expect(screen.getByRole("combobox", { name: "Usual hours: end" })).toHaveValue("15:00");
  });

  /**
   * @given Another person's change found by the preview, some time after the page was read.
   * @when It is put on the page.
   * @then The preview is not asked a second time.
   */
  it("does not ask again for what it has just been told", async () => {
    const { network } = await openForm();
    await says("Nothing changes");
    const asked = network.count(PREVIEW);
    network.on(HOURS, theirsToday);
    setSystemTime(new Date("2026-12-27T09:00:05Z"));

    typeTime("Usual hours: end", "15:00");

    await says("instead of 08:00 to 16:00.");
    await act(() => new Promise((resolve) => setTimeout(resolve, 800)));
    expect(network.count(PREVIEW)).toBe(asked + 1);
  });

  /**
   * @given A preview that failed, and is refused when tried again.
   * @when Hours are typed after that.
   * @then The message takes focus, and no later answer takes it from the box being typed in.
   */
  it("gives focus to what a retry was answered with, once", async () => {
    const { network } = await openForm();
    network.on(PREVIEW, conflict);
    typeTime("Usual hours: end", "15:00");
    await says("This could not be worked out.");
    network.on(PREVIEW, () => refusal("/startsOn"));
    const again = within(happens()).getByRole("button", { name: "Try again" });
    again.focus();

    fireEvent.click(again);

    await focused("Fix what is marked to see this.");
    network.on(PREVIEW, () => periodsBody(fromToday));
    const box = screen.getByRole("combobox", { name: "Usual hours: end" });
    typeTime("Usual hours: end", "14:00");
    box.focus();
    await says("instead of");
    expect(box).toHaveFocus();
  });

  /**
   * @given A preview whose request was given up while the hours were being read.
   * @when The hours arrive.
   * @then They are not used.
   */
  it("drops the hours read for a preview that was given up", async () => {
    const { network } = await openForm();
    const given = new AbortController();
    const used: unknown[] = [];
    network.on(HOURS, () => {
      given.abort();
      return { status: 200, body: withRamadan };
    });
    const { queryFn } = hoursPreviewQuery("user", office.publicId, 0, null, (read) =>
      used.push(read),
    );
    if (typeof queryFn !== "function") throw new Error("A preview is always asked");

    // Only the signal is read by this query.
    const asked = queryFn({ signal: given.signal } as never);

    await expect(Promise.resolve(asked)).rejects.toThrow();
    expect(used).toEqual([]);
  });

  /**
   * @given A change ready to be saved.
   * @when The form is sent twice before the page is drawn again.
   * @then One change is sent and the form saves it.
   */
  it("sends one change when Save is pressed twice", async () => {
    const { network } = await openForm();
    const sent = saving(network);
    typeTime("Usual hours: end", "15:00");
    const button = screen.getByRole("button", { name: "Save hours" });

    fireEvent.click(button);
    fireEvent.click(button);

    await focused("Hours saved.");
    expect(sent).toHaveLength(1);
  });

  /**
   * @given The change form.
   * @when It is cancelled.
   * @then The week comes back and focus returns to Change hours.
   */
  it("returns to the week when the form is cancelled", async () => {
    await openForm();

    click("Cancel");

    expect(screen.getByRole("button", { name: "Change hours" })).toHaveFocus();
    expect(screen.queryByRole("button", { name: "Save hours" })).not.toBeInTheDocument();
  });
});

const cancelled = () =>
  hoursList(
    [usual, { ...ramadan, state: "CANCELLED", cancelledAt: at, insteadPublicId: null }],
    [["2026-12-01", null, usual]],
  );

async function askToCancel(setup?: Setup) {
  const app = renderShift(setup);
  fireEvent.click(await screen.findByRole("button", { name: /^8 Feb 2027/ }));
  click("Cancel this change");
  return { ...app, dialog: screen.getByRole("dialog") };
}

describe("Cancelling a planned change", () => {
  /**
   * @given A planned change chosen.
   * @when It is cancelled and confirmed.
   * @then The question says on which dates what applies instead, the cancel is sent and the
   * hours are read again.
   */
  it("asks first, saying what applies instead and when", async () => {
    const { network, queries, dialog } = await askToCancel();
    const list = companyShiftsQuery("e4827627-311b-4fe2-a73d-387967af596f").queryKey;
    queries.setQueryData(list, { items: [office] });
    const shiftReads = network.count("GET /api/v1/company/shifts/{shiftPublicId}");
    let sent: unknown;
    network.on(CANCEL, (input) => {
      sent = input;
      return { status: 200, body: ramadan };
    });
    expect(dialog).toHaveTextContent("The hours planned from 8 Feb 2027 will not happen. Instead:");
    expect(dialog).toHaveTextContent(
      "8 Feb 2027 to 9 Mar 2027: Sunday to Thursday 09:00 to 17:00.",
    );
    const reads = network.count(HOURS);

    click("Cancel change", dialog);

    await focused("Change cancelled.");
    expect(sent).toEqual({
      params: { shiftPublicId: office.publicId, hoursPublicId: ramadan.publicId },
    });
    expect(network.count(HOURS)).toBeGreaterThan(reads);
    expect(network.count("GET /api/v1/company/shifts/{shiftPublicId}")).toBeGreaterThan(shiftReads);
    expect(queries.getQueryState(list)?.isInvalidated).toBe(true);
  });

  /**
   * @given A planned lasting change that a temporary one lies over for a part.
   * @when Its cancel is asked about.
   * @then Only the dates it applies on are told, each with what applies instead.
   */
  it("tells only the dates the change applies on", async () => {
    const planned = storedHours(3, {
      startsOn: "2027-02-01",
      state: "SCHEDULED",
      days: officeWeek(work("08:00", "16:00")),
      insteadPublicId: usual.publicId,
    });
    renderShift({
      list: hoursList(
        [usual, planned, ramadan],
        [
          ["2026-12-01", "2027-01-31", usual],
          ["2027-02-01", "2027-02-07", planned],
          ["2027-02-08", "2027-03-09", ramadan],
          ["2027-03-10", null, planned],
        ],
      ),
    });
    fireEvent.click(await screen.findByRole("button", { name: /^1 Feb 2027/ }));

    click("Cancel this change");

    const lines = within(screen.getByRole("dialog")).getAllByRole("listitem");
    expect(lines.map((line) => line.textContent)).toEqual([
      "1 Feb 2027 to 7 Feb 2027: Sunday to Thursday 09:00 to 17:00.",
      "From 10 Mar 2027: Sunday to Thursday 09:00 to 17:00.",
    ]);
  });

  /**
   * @given A cancel that was made but whose answer is lost.
   * @when It is confirmed.
   * @then The hours are read again and it says the change was cancelled.
   */
  it("finds that a cancel with a lost answer was made", async () => {
    const { network, dialog } = await askToCancel();
    network.on(CANCEL, () => {
      network.on(HOURS, () => ({ status: 200, body: cancelled() }));
      throw new Error("lost");
    });

    click("Cancel change", dialog);

    await focused("Change cancelled.");
  });

  /**
   * @given A cancel that never arrived.
   * @when It is confirmed.
   * @then It says the change was not cancelled and can be tried again.
   */
  it("finds that a cancel with a lost answer was not made", async () => {
    const { network, dialog } = await askToCancel();
    network.on(CANCEL, () => {
      throw new Error("lost");
    });

    click("Cancel change", dialog);

    await focused("The change was not cancelled. Try again.");
    expect(within(dialog).getByRole("button", { name: "Cancel change" })).toBeEnabled();
  });

  /**
   * @given A cancel still being sent.
   * @when "Keep it", Escape and the backdrop are tried, and then the cancel fails and the
   * question is opened again.
   * @then Nothing closes it while sending, and the old failure is not shown again.
   */
  it("stays open while sending, and forgets an old failure", async () => {
    const { network, dialog } = await askToCancel();
    const answer = held<void>();
    network.on(CANCEL, async () => {
      await answer.promise;
      throw new Error("lost");
    });
    click("Cancel change", dialog);
    await waitFor(() => expect(network.count(CANCEL)).toBe(1));
    expect(within(dialog).getByRole("button", { name: "Keep it" })).toBeDisabled();

    click("Keep it", dialog);
    fireEvent.keyDown(document, { key: "Escape" });
    fireEvent.click(document.querySelector("[aria-hidden='true'].fixed") ?? document.body);
    await act(() => new Promise((resolve) => setTimeout(resolve, 300)));

    expect(screen.getByRole("dialog")).toBeInTheDocument();
    answer.answer();
    await focused("The change was not cancelled. Try again.");
    click("Keep it", dialog);
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    click("Cancel this change");
    expect(within(screen.getByRole("dialog")).queryByRole("alert")).not.toBeInTheDocument();
  });

  /**
   * @given The question whether to cancel a planned change.
   * @when It is confirmed twice before the page is drawn again.
   * @then One cancel is sent.
   */
  it("cancels once when confirmed twice", async () => {
    const { network, dialog } = await askToCancel();
    network.on(CANCEL, () => ({ status: 200, body: ramadan }));
    const confirm = within(dialog).getByRole("button", { name: "Cancel change" });

    fireEvent.click(confirm);
    fireEvent.click(confirm);

    await focused("Change cancelled.");
    expect(network.count(CANCEL)).toBe(1);
  });

  /**
   * @given Hours someone else has changed.
   * @when The cancel is confirmed.
   * @then The question closes and says who changed them.
   */
  it("closes and says that someone else changed the hours", async () => {
    const { network, dialog } = await askToCancel();
    network.on(CANCEL, conflict);

    click("Cancel change", dialog);

    await focused("Someone else changed these hours, so nothing was cancelled.");
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  /**
   * @given A planned change that differs only in holidays.
   * @when Its cancel is asked about.
   * @then It says what changes about holidays, and on which dates.
   */
  it("says what cancelling a change of holidays changes", async () => {
    const holidays = { ...ramadan, days: usual.days, worksOnHolidays: true };
    const { dialog } = await askToCancel({
      list: hoursList(
        [usual, holidays],
        [
          ["2026-12-01", "2027-02-07", usual],
          ["2027-02-08", "2027-03-09", holidays],
          ["2027-03-10", null, usual],
        ],
      ),
    });

    expect(within(dialog).getByRole("listitem").textContent).toBe(
      "8 Feb 2027 to 9 Mar 2027: The shift no longer works on holidays.",
    );
  });

  /**
   * @given A server that does not let the cancel be made.
   * @when It is confirmed.
   * @then The hours are read again and why is said.
   */
  it("reads the hours again after a cancel fails", async () => {
    const { network, dialog } = await askToCancel();
    network.on(CANCEL, () => ({ status: 403, body: problemBody(403) }));
    const reads = network.count(HOURS);

    click("Cancel change", dialog);

    await focused("Your role does not let you do this.");
    expect(network.count(HOURS)).toBeGreaterThan(reads);
  });

  /**
   * @given A Company that stopped accepting changes.
   * @when The cancel is refused and the new state is still being read.
   * @then The question waits for it before saying why.
   */
  it("waits for its recovery before saying why", async () => {
    const { network, dialog } = await askToCancel();
    const policy = held<{ status: number; body: unknown }>();
    network.on(CANCEL, () => {
      network.on("GET /api/v1/company/access-policy", () => policy.promise);
      return {
        status: 403,
        body: problemBody(403, { code: "COMPANY_ACCESS_DENIED", mode: "READ_ONLY" }),
      };
    });
    click("Cancel change", dialog);
    await waitFor(() => expect(network.count("GET /api/v1/company/access-policy")).toBe(2));
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)));

    expect(within(dialog).queryByRole("alert")).not.toBeInTheDocument();
    policy.answer({ status: 200, body: accessPolicyBody("READ_ONLY") });
    await focused("The company does not accept changes right now.");
  });

  /**
   * @given A cancel whose answer is lost, and hours that cannot be read after it.
   * @when It is confirmed.
   * @then It says that it is not certain.
   */
  it("says it is not certain when the lost cancel cannot be checked", async () => {
    const { network, dialog } = await askToCancel();
    network.on(CANCEL, () => {
      network.on(HOURS, () => {
        throw new Error("lost");
      });
      throw new Error("lost");
    });

    click("Cancel change", dialog);

    await focused("It is not certain that this was saved. Check the list before trying again.");
  });

  /**
   * @given A planned change the server says cannot be cancelled.
   * @when It is chosen.
   * @then No cancel is offered.
   */
  it("offers no cancel without hours to apply instead", async () => {
    renderShift({
      list: hoursList(
        [usual, { ...ramadan, insteadPublicId: null }],
        [
          ["2026-12-01", "2027-02-07", usual],
          ["2027-02-08", null, ramadan],
        ],
      ),
    });

    fireEvent.click(await screen.findByRole("button", { name: /^From 8 Feb 2027/ }));

    expect(screen.queryByRole("button", { name: "Cancel this change" })).not.toBeInTheDocument();
  });
});

describe("Hours over time in Arabic", () => {
  /**
   * @given The portal in Arabic.
   * @when The page is opened and the form with it.
   * @then Periods, states and the question of when read in Arabic.
   */
  it("reads in Arabic", async () => {
    usePreferencesStore.setState({ locale: "ar" });
    await i18next.changeLanguage("ar");
    renderShift();
    const change = await screen.findByRole("button", { name: "تغيير الساعات" });
    expect(screen.getByRole("list", { name: "ساعات العمل حسب التاريخ" })).toHaveTextContent(
      "مجدولة",
    );

    await waitFor(() => expect(change).toBeEnabled());
    fireEvent.click(change);

    expect(screen.getByRole("group", { name: "متى يبدأ التغيير؟" })).toBeVisible();
  });
});

const affected = (count: number) => ({
  code: "WORK_PERIODS_CLASH",
  people: Array.from({ length: count }, (_, at) => ({
    publicId: `0c4${at}0000-3333-4333-8333-333333333333`,
    name: `Person ${at}`,
    clash: clash(),
  })),
  peopleTotal: 130,
});

describe("Hours that would give people overlapping work", () => {
  const refusing = () => ({
    status: 422 as const,
    body: problemBody(422, { invalidParams: ["days"], ...affected(7) }),
  });

  /**
   * @given New hours that would give people overlapping work.
   * @when The preview refuses them.
   * @then Those listed are named with a reason, all are counted, the list of people can be opened,
   *   and what was typed stays.
   */
  it("names who would be affected", async () => {
    const { network } = await openForm({ permissions: [...all, "company-shifts:assign"] });
    network.on(PREVIEW, refusing);
    typeTime("Usual hours: end", "15:00");

    const alert = await screen.findByRole("alert", undefined, later);
    expect(alert).toHaveTextContent("130 people would have overlapping work.");
    expect(alert).toHaveTextContent("Person 0: overlap on Tuesday 5 Jan 2027, 05:00 to 06:00");
    expect(within(alert).getByText("Show 2 more").closest("details")).not.toHaveAttribute("open");
    expect(alert).toHaveTextContent("Only the first 7 are listed.");
    expect(alert).toHaveTextContent("Change the hours, choose another date, or cancel.");
    expect(within(alert).getByRole("link", { name: "Open Shift assignments" })).toHaveAttribute(
      "href",
      "/company/shift-assignments",
    );
    expect(screen.getByRole("combobox", { name: "Usual hours: end" })).toHaveValue("15:00");
    expect(happens()).not.toHaveTextContent("Try again");
    expect(document.body).not.toHaveTextContent("internal-detail-canary");
  });

  /**
   * @given A reader who may not open the list of people.
   * @when Saving is refused for overlapping work.
   * @then The people are named with no link, and nothing says someone else changed the hours.
   */
  it("offers no link to someone who may not open the list", async () => {
    const { network } = await openForm();
    network.on(SAVE, refusing);
    typeTime("Usual hours: end", "15:00");
    save();

    const alert = await screen.findByRole("alert", undefined, later);
    expect(alert).toHaveTextContent("130 people would have overlapping work.");
    expect(within(alert).queryByRole("link")).not.toBeInTheDocument();
  });

  /**
   * @given A planned change whose cancellation would give people overlapping work.
   * @when It is confirmed.
   * @then The question stays open and names them, not as a change someone else made.
   */
  it("names who a cancellation would affect", async () => {
    const { network, dialog } = await askToCancel();
    network.on(CANCEL, () => ({ status: 409, body: problemBody(409, affected(2)) }));
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel change" }));

    const alert = await within(dialog).findByRole("alert");
    expect(alert).toHaveTextContent("130 people would have overlapping work.");
    expect(alert).toHaveTextContent("Person 1");
    expect(alert).toHaveTextContent("Keep the planned change, or change their Shifts first.");
    expect(within(dialog).getByRole("button", { name: "Cancel change" })).toBeDisabled();
    expect(within(dialog).getByRole("button", { name: "Keep it" })).toBeEnabled();
  });
});

describe("A change of hours the server will not preview", () => {
  /**
   * @given Someone who may not read the access policy, changing hours.
   * @when The preview is refused as read-only.
   * @then The page says the workspace is read-only.
   */
  it("says why", async () => {
    const { network } = await openForm({
      permissions: ["company-shifts:read", "company-shifts:update"],
    });
    network.on(PREVIEW, () => ({
      status: 403,
      body: problemBody(403, { code: "COMPANY_ACCESS_DENIED", mode: "READ_ONLY" }),
    }));

    typeTime("Usual hours: end", "15:00");

    expect(
      await screen.findByText("Your company workspace is read-only", undefined, later),
    ).toBeInTheDocument();
  });
});

describe("Who a change of hours reaches", () => {
  const counted = (employeesAffected: number, employees: number, managers: number) => () => {
    const answer = periodsBody(fromToday);
    return {
      ...answer,
      body: { ...answer.body, employeesAffected, notified: { employees, managers } },
    };
  };

  async function previewed(answer: ReturnType<typeof counted>) {
    const app = await openForm();
    app.network.on(PREVIEW, answer);
    typeTime("Usual hours: end", "15:00");
    return app;
  }

  /**
   * @given A change the server says alters the days of 12 people, 11 of them and 2 Managers told.
   * @when It is previewed.
   * @then Both are said beside the effect, in the part that is announced.
   */
  it("says how many people change and who is told", async () => {
    await previewed(counted(12, 11, 2));

    await says("Changes the days of 12 people.");
    expect(happens()).toHaveTextContent("11 people and 2 managers will be notified in the portal.");
    expect(
      screen.getByText("Changes the days of 12 people.").closest("[aria-live='polite']"),
    ).not.toBeNull();
  });

  /**
   * @given A change that alters nobody's days.
   * @when It is previewed.
   * @then It says so, and says nothing of notifications.
   */
  it("says that no one's days change", async () => {
    await previewed(counted(0, 0, 0));

    await says("No one's days change.");
    expect(happens()).not.toHaveTextContent("notified");
  });

  /**
   * @given A change that alters someone's days with nobody to tell.
   * @when It is previewed.
   * @then It says nobody will be notified.
   */
  it("says when nobody would be told", async () => {
    await previewed(counted(1, 0, 0));

    await says("Changes the days of 1 person.");
    expect(happens()).toHaveTextContent("Nobody will be notified.");
  });

  /**
   * @given A change that only a Manager would be told of.
   * @when It is previewed.
   * @then Only the Manager is said to be notified.
   */
  it("says when only Managers would be told", async () => {
    await previewed(counted(1, 0, 1));

    await says("1 manager will be notified in the portal.");
    expect(happens()).not.toHaveTextContent("person will be notified");
  });

  /**
   * @given A count shown for one draft.
   * @when The draft is edited and the new answer is still to come.
   * @then The old count is gone, and the new one shows when it arrives.
   */
  it("never shows the count of another draft", async () => {
    const { network } = await previewed(counted(12, 11, 2));
    await says("Changes the days of 12 people.");
    const next = held<ReturnType<ReturnType<typeof counted>>>();
    network.on(PREVIEW, () => next.promise);

    typeTime("Usual hours: end", "14:00");

    expect(happens()).not.toHaveTextContent("12 people");
    await waitFor(() => expect(network.count(PREVIEW)).toBeGreaterThan(2), later);
    expect(happens()).not.toHaveTextContent("12 people");
    next.answer(counted(3, 3, 0)());
    await says("Changes the days of 3 people.");
    expect(happens()).toHaveTextContent("3 people will be notified in the portal.");
  });

  /**
   * @given The Arabic portal, and a change that alters two people's days.
   * @when It is previewed.
   * @then The two are said as a figure with the plural noun.
   */
  it("says two people in Arabic with the figure", async () => {
    usePreferencesStore.setState({ locale: "ar" });
    await i18next.changeLanguage("ar");
    const app = renderShift();
    app.network.on(PREVIEW, counted(2, 2, 1));
    fireEvent.click(await screen.findByRole("button", { name: "تغيير الساعات" }));

    const region = () => screen.getByRole("region", { name: "ماذا سيحدث" });

    await waitFor(() => expect(region()).toHaveTextContent("تتغيّر أيام 2 من الموظفين."), later);
    expect(region()).toHaveTextContent("سيصل إشعار في البوابة إلى 2 من الموظفين ومدير واحد.");
  });
});
