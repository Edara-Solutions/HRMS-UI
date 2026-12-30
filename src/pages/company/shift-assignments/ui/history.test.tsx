import { afterEach, beforeEach, describe, expect, it, setSystemTime } from "bun:test";

import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";

import { useCompanySession } from "@/shared/auth";
import { usePreferencesStore } from "@/shared/config";
import { i18next } from "@/shared/i18n";

import { companySessionFixture } from "../../../../test/audience-fixtures";
import { clashProblem } from "../../../../test/clash-fixtures";
import { accessPolicyBody } from "../../../../test/company-organization-fixtures";
import { problemBody } from "../../../../test/operation-fakes";
import {
  period,
  scheduledPerson,
  shiftIds,
  unscheduledPerson,
} from "../../../../test/shift-assignment-fixtures";
import {
  all,
  choose,
  chooseShift,
  later,
  pickDate,
  planner,
  press,
  renderPage,
} from "./page-harness";

const hr = [...all, "company-shifts:correct"];
const reader = planner.filter((permission) => permission !== "company-shifts:assign");

const base = "/api/v1/company/users/{publicId}";
const HISTORY = `GET ${base}/shift-assignments`;
const DAYS = `GET ${base}/day-changes`;
const PREVIEW = `POST ${base}/shift-assignments/corrections/preview`;
const CORRECT = `POST ${base}/shift-assignments/corrections`;
const DAY_PREVIEW = `POST ${base}/day-changes/corrections/preview`;
const DAY_CORRECT = `POST ${base}/day-changes/corrections`;
const CANCEL_PREVIEW = `POST ${base}/shift-assignments/{assignmentPublicId}/cancel/preview`;
const CANCEL = `POST ${base}/shift-assignments/{assignmentPublicId}/cancel`;

const id = (n: number) => `0e000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const at = "2026-12-20T10:00:00.000Z";
type State = "SCHEDULED" | "ACTIVE" | "ENDED" | "CANCELLED" | "CORRECTED";
interface Note {
  at: string;
  reason?: string | null;
}

function record(
  n: number,
  shift: "office" | "night" | "early",
  startsOn: string,
  endsOn: string | null,
  state: State,
  notes: {
    addedByCorrection?: Note;
    corrected?: Note & { replacedByPublicId: string | null };
  } = {},
) {
  return {
    publicId: id(n),
    shiftPublicId: shiftIds[shift],
    shiftName: { office: "Office", night: "Night", early: "Early" }[shift],
    shiftNameLanguage: "en" as const,
    shiftSecondName: null,
    startsOn,
    endsOn,
    cycleStartsOn: null,
    state,
    cancelledAt: null,
    addedByCorrection: notes.addedByCorrection ?? null,
    corrected: notes.corrected ?? null,
  };
}

const dayChange = (n: number, date: string, state: State = "ENDED") => ({
  publicId: id(n),
  date,
  day: { kind: "off" as const },
  state,
  cancelledAt: null,
  addedByCorrection: null,
  corrected: null,
});

const assignments = [
  record(1, "early", "2026-11-01", "2026-11-30", "CORRECTED", {
    corrected: { at, reason: "Wrong rota canary", replacedByPublicId: id(2) },
  }),
  record(2, "night", "2026-11-01", "2026-11-30", "ENDED", {
    addedByCorrection: { at, reason: "Wrong rota canary" },
  }),
  record(3, "office", "2026-12-01", null, "ACTIVE"),
  record(4, "night", "2027-01-10", null, "SCHEDULED"),
];

const daysPage = (items: ReturnType<typeof dayChange>[], page = 1, totalPages = 1) => ({
  items,
  meta: { mode: "page" as const, page, pageSize: 100, totalItems: items.length, totalPages },
});

const told = { employee: true, manager: false };
const preview = () => ({
  currentPeriods: [period("office", "2026-12-01")],
  periods: [
    period("office", "2026-12-01", "2026-12-06"),
    period("night", "2026-12-07", null, null),
  ],
  replacedPublicIds: [id(3)],
  notified: told,
});
const dayPreview = () => ({
  before: { source: "DAY_CHANGE" as const, day: { kind: "off" as const } },
  after: {
    source: "DAY_CHANGE" as const,
    day: { kind: "remote" as const, periods: [{ start: "09:00", end: "17:00" }] },
  },
  replacedPublicId: id(9),
  notified: told,
});

beforeEach(() => setSystemTime(new Date("2026-12-29T09:00:00.000Z")));

afterEach(async () => {
  cleanup();
  setSystemTime();
  useCompanySession.getState().clearSession();
  usePreferencesStore.setState({ locale: "en" });
  await i18next.changeLanguage("en");
});

function page(permissions = hr, search = "") {
  const rendered = renderPage({
    permissions,
    search,
    people: [scheduledPerson(), unscheduledPerson()],
  });
  const { network } = rendered;
  const ok = (body: unknown) => () => ({ status: 200, body });
  network.on(HISTORY, ok({ items: assignments, periods: [] }));
  network.on(DAYS, ok(daysPage([dayChange(9, "2026-12-15")])));
  network.on(PREVIEW, ok(preview()));
  network.on(CORRECT, ok(history(record(5, "night", "2026-12-07", null, "ACTIVE"))));
  network.on(DAY_PREVIEW, ok(dayPreview()));
  network.on(
    DAY_CORRECT,
    ok({
      dayChange: history(dayChange(10, "2026-12-15")),
      before: dayPreview().before,
      after: dayPreview().after,
    }),
  );
  network.on(CANCEL_PREVIEW, ok({ currentPeriods: [], periods: [], notified: told }));
  network.on(CANCEL, ok(history(record(4, "night", "2027-01-10", null, "CANCELLED"))));
  return rendered;
}

/** A written record is answered without the notes a history adds. */
function history<T extends { addedByCorrection: unknown; corrected: unknown }>(item: T) {
  const { addedByCorrection: _added, corrected: _corrected, ...written } = item;
  return written;
}

const sidePanel = () => screen.getByRole("complementary");
async function openHistory(name = "Omar Nabil") {
  const panel = await choose(name);
  press("Shift history", panel);
  await screen.findByRole("list", { name: "History" });
  return sidePanel();
}
const entries = () =>
  within(screen.getByRole("list", { name: "History" })).getAllByRole("listitem");
const entry = (text: RegExp) =>
  entries().find((item) => text.test(item.textContent ?? "")) as HTMLElement;
const effect = () => screen.getByRole("region", { name: "What will change" });
const reason = () => screen.getByRole("textbox", { name: "Reason" });
const giveReason = (text = "Entered by mistake") =>
  fireEvent.change(reason(), { target: { value: text } });
const save = () => screen.getByRole("button", { name: "Save correction" });
const sentBody = (network: ReturnType<typeof page>["network"], key: string) =>
  (network.calls.filter((call) => call.key === key).at(-1)?.input as { body: unknown }).body;

describe("Reading someone's history", () => {
  /**
   * @given An HR reader and someone with a corrected, an ended, a current and a planned Shift and a
   *   changed day.
   * @when Their history is opened.
   * @then All are listed newest first with their state in words, and the corrected one says what
   *   replaced it and why.
   */
  it("lists Shifts and days newest first, with what replaced a corrected one", async () => {
    page();

    const panel = await openHistory();

    expect(panel).toHaveAccessibleName("Shift history of Omar Nabil");
    expect(
      entries().map((item) => item.textContent?.match(/Planned|One day|Now|Corrected|Ended/)?.[0]),
    ).toEqual(["Planned", "One day", "Now", "Ended", "Corrected"]);
    expect(entry(/Early/)).toHaveTextContent("Replaced by: Night, 1 Nov 2026 – 30 Nov 2026.");
    expect(entry(/Early/)).toHaveTextContent("Wrong rota canary");
  });

  /**
   * @given A Shift Planner, and a history that carries reasons it should not.
   * @when It is opened.
   * @then No reason and no correction is shown, and the planned Shift can still be cancelled.
   */
  it("shows a Shift Planner no reason and offers no correction", async () => {
    page(planner);

    await openHistory();

    expect(document.body).not.toHaveTextContent("Wrong rota canary");
    expect(document.body).not.toHaveTextContent("Reason:");
    expect(screen.queryByRole("button", { name: "Correct" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Remove" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Add a forgotten Shift" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Cancel this plan" })).toBeInTheDocument();
  });

  /**
   * @given Someone who may read Shifts and not assign them.
   * @when A person is chosen.
   * @then No history is offered and none is asked for.
   */
  it("offers no history to someone who may only read", async () => {
    const { network } = page(reader);

    const panel = await choose("Omar Nabil");

    expect(within(panel).queryByRole("button", { name: "Shift history" })).not.toBeInTheDocument();
    expect(network.count(HISTORY)).toBe(0);
  });

  /**
   * @given An open history with reasons.
   * @when The right to correct is taken away.
   * @then The reasons leave the page and what was cached.
   */
  it("forgets reasons once the right to correct is lost", async () => {
    const { network, queries } = page();
    await openHistory();
    network.on(HISTORY, () => ({ status: 200, body: { items: [], periods: [] } }));

    act(() =>
      useCompanySession.getState().setSession(companySessionFixture({ permissions: planner })),
    );

    await waitFor(() => expect(document.body).not.toHaveTextContent("Wrong rota canary"));
    await waitFor(() =>
      expect(
        JSON.stringify(
          queries
            .getQueryCache()
            .getAll()
            .map((query) => query.state.data),
        ),
      ).not.toContain("Wrong rota canary"),
    );
  });

  /**
   * @given More changed days than one page holds.
   * @when The history is opened and earlier days are asked for.
   * @then The newest page is shown first and the one before is added.
   */
  it("loads changed days in parts, newest first", async () => {
    const { network } = page();
    network.on(DAYS, (input) => {
      const { query } = input as { query: { page: number } };
      const items = query.page === 2 ? [dayChange(9, "2026-12-15")] : [dayChange(8, "2026-10-05")];
      return { status: 200, body: daysPage(items, query.page, 2) };
    });

    await openHistory();
    expect(entry(/15 Dec/)).toBeDefined();
    expect(entry(/5 Oct/)).toBeUndefined();
    press("Show earlier day changes");

    await waitFor(() => expect(entry(/5 Oct/)).toBeDefined());
    expect(
      screen.queryByRole("button", { name: "Show earlier day changes" }),
    ).not.toBeInTheDocument();
  });

  /**
   * @given The board.
   * @when A person is chosen by name and their history is opened.
   * @then The same history is in the side panel.
   */
  it("opens from the board", async () => {
    page(hr, "?view=board");
    await screen.findByRole("grid");

    press("Assign Shift to Omar Nabil");
    press("Shift history", sidePanel());

    expect(await screen.findByRole("list", { name: "History" })).toBeInTheDocument();
  });
});

describe("Cancelling a planned Shift from the history", () => {
  /**
   * @given A planned Shift.
   * @when Cancelling is asked for and confirmed.
   * @then Nothing is sent before the server has said what it would do, then it is cancelled once.
   */
  it("previews and then cancels", async () => {
    const { network } = page(planner);
    await openHistory();

    press("Cancel this plan");
    expect(network.count(CANCEL)).toBe(0);
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Cancel the plan" })).toBeEnabled(),
    );
    press("Cancel the plan");

    expect(await screen.findByText("The plan was cancelled.")).toHaveFocus();
    expect(network.count(CANCEL)).toBe(1);
  });

  /**
   * @given A plan the server will not let go.
   * @when Cancelling is asked for.
   * @then It says so and cannot be confirmed.
   */
  it("does not offer what the preview refuses", async () => {
    const { network } = page();
    network.on(CANCEL_PREVIEW, () => ({ status: 409, body: problemBody(409) }));
    await openHistory();

    press("Cancel this plan");

    expect(await screen.findByText("This plan cannot be cancelled.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Cancel the plan" })).toBeDisabled();
  });
});

describe("Correcting the past", () => {
  /**
   * @given An ended Shift.
   * @when Its first day is changed and a reason written.
   * @then The changed days and who is told are shown, and only then is it saved, once, with the
   *   reason, and the history read again.
   */
  it("corrects a past Shift after showing its effect", async () => {
    const { network } = page();
    await openHistory();
    press("Correct", entry(/Night.*Ended/));
    expect(screen.getByRole("heading", { name: "Correct this Shift" })).toHaveFocus();
    expect(save()).toBeDisabled();
    expect(network.count(PREVIEW)).toBe(0);

    await chooseShift(sidePanel(), /Office/);
    await waitFor(() => expect(effect()).toHaveTextContent("Office → Night"), later);
    expect(effect()).toHaveTextContent("Omar Nabil will be notified in the portal.");
    expect(save()).toBeDisabled();
    giveReason();
    fireEvent.click(save());

    expect(await screen.findByText("The correction was saved.")).toHaveFocus();
    expect(sentBody(network, PREVIEW)).not.toHaveProperty("reason");
    expect(sentBody(network, CORRECT)).toEqual({
      replacesPublicId: id(2),
      assignment: { shiftPublicId: shiftIds.office, startsOn: "2026-11-01", endsOn: "2026-11-30" },
      reason: "Entered by mistake",
    });
    expect(network.count(CORRECT)).toBe(1);
    expect(network.count(HISTORY)).toBe(2);
  });

  /**
   * @given A past Shift given by mistake.
   * @when It is removed with a reason.
   * @then Only the record to replace and the reason are sent.
   */
  it("removes a Shift given by mistake", async () => {
    const { network } = page();
    await openHistory();

    press("Remove", entry(/Night.*Ended/));
    await waitFor(() => expect(effect()).toHaveTextContent("Office → Night"), later);
    expect(screen.getByText(/The old record stays visible/)).toBeInTheDocument();
    giveReason();
    fireEvent.click(save());

    await screen.findByText("The correction was saved.");
    expect(sentBody(network, CORRECT)).toEqual({
      replacesPublicId: id(2),
      reason: "Entered by mistake",
    });
  });

  /**
   * @given A Shift that was never recorded.
   * @when It is added with its first day.
   * @then A new assignment is sent, replacing nothing.
   */
  it("adds a forgotten Shift", async () => {
    const { network } = page();
    await openHistory();

    press("Add a forgotten Shift");
    await chooseShift(sidePanel(), /Night/);
    await pickDate("From date", -1, /^Monday,? 7 December 2026$/);
    giveReason();
    await waitFor(() => expect(save()).toBeEnabled(), later);
    fireEvent.click(save());

    await screen.findByText("The correction was saved.");
    expect(sentBody(network, CORRECT)).toEqual({
      assignment: { shiftPublicId: shiftIds.night, startsOn: "2026-12-07" },
      reason: "Entered by mistake",
    });
  });

  /**
   * @given A past day off.
   * @when It is corrected to remote work, and another removed.
   * @then The day before and after are shown and the day, or nothing, is sent for the date.
   */
  it("changes and removes a past day", async () => {
    const { network } = page();
    await openHistory();

    press("Correct", entry(/One day/));
    fireEvent.click(screen.getByRole("radio", { name: "Remote" }));
    await waitFor(() => expect(effect()).toHaveTextContent("Off → Remote"), later);
    giveReason();
    fireEvent.click(save());
    await screen.findByText("The correction was saved.");
    expect(sentBody(network, DAY_CORRECT)).toMatchObject({
      date: "2026-12-15",
      day: { kind: "remote" },
      reason: "Entered by mistake",
    });

    press("Remove", entry(/One day/));
    giveReason();
    await waitFor(() => expect(save()).toBeEnabled(), later);
    fireEvent.click(save());
    await waitFor(() => expect(network.count(DAY_CORRECT)).toBe(2));
    expect(sentBody(network, DAY_CORRECT)).toEqual({
      date: "2026-12-15",
      day: null,
      reason: "Entered by mistake",
    });
  });

  /**
   * @given A correction that would overlap other work.
   * @when It is previewed.
   * @then The shared explanation says why and it cannot be saved.
   */
  it("explains an overlap and does not save", async () => {
    const { network } = page();
    network.on(PREVIEW, () => ({
      status: 409,
      body: problemBody(409, clashProblem(["assignment/startsOn"])),
    }));
    await openHistory();

    press("Remove", entry(/Night.*Ended/));
    giveReason();

    expect(await screen.findByRole("alert", undefined, later)).toHaveTextContent("Omar Nabil");
    expect(save()).toBeDisabled();
  });

  /**
   * @given A checked correction.
   * @when The form is changed and the new preview has not answered.
   * @then The old answer cannot be saved.
   */
  it("does not save on a stale preview", async () => {
    const { network } = page();
    await openHistory();
    press("Correct", entry(/Night.*Ended/));
    await chooseShift(sidePanel(), /Office/);
    giveReason();
    await waitFor(() => expect(save()).toBeEnabled(), later);

    network.on(PREVIEW, () => new Promise(() => {}));
    await chooseShift(sidePanel(), /Night/);
    await chooseShift(sidePanel(), /Office/);

    expect(save()).toBeDisabled();
    expect(network.count(CORRECT)).toBe(0);
  });

  /**
   * @given A reason typed into a correction.
   * @when Changes are turned off and the preview is asked again.
   * @then The form keeps what was typed, says why, and cannot be saved.
   */
  it("keeps the form when the workspace turns read-only", async () => {
    const { network } = page();
    network.on(PREVIEW, () => ({
      status: 403,
      body: problemBody(403, { code: "COMPANY_ACCESS_DENIED", mode: "READ_ONLY" }),
    }));
    network.on("GET /api/v1/company/access-policy", () => ({
      status: 200,
      body: accessPolicyBody("NORMAL"),
    }));
    await openHistory();
    press("Correct", entry(/Night.*Ended/));
    network.on("GET /api/v1/company/access-policy", () => ({
      status: 200,
      body: accessPolicyBody("READ_ONLY"),
    }));
    giveReason();
    await chooseShift(sidePanel(), /Office/);

    await screen.findByText("Your company workspace is read-only", undefined, later);
    expect(reason()).toHaveValue("Entered by mistake");
    expect(save()).toBeDisabled();
  });

  /**
   * @given A save the server cannot confirm.
   * @when It is pressed.
   * @then The reason is kept and it says so.
   */
  it("keeps the form when saving fails", async () => {
    const { network } = page();
    network.on(CORRECT, () => ({ status: 500, body: problemBody(500) }));
    await openHistory();
    press("Remove", entry(/Night.*Ended/));
    giveReason();
    await waitFor(() => expect(save()).toBeEnabled(), later);
    fireEvent.click(save());

    expect(await screen.findByText(/We could not confirm that this was saved/)).toBeInTheDocument();
    expect(reason()).toHaveValue("Entered by mistake");
  });

  /**
   * @given A reason typed into a correction.
   * @when Another person is chosen.
   * @then The reader is asked before it is lost.
   */
  it("asks before a typed correction is left", async () => {
    page();
    await openHistory();
    press("Remove", entry(/Night.*Ended/));
    giveReason();

    press("Close", sidePanel());

    expect(await screen.findByRole("dialog", { name: "Discard this change?" })).toBeInTheDocument();
  });

  /**
   * @given An open correction.
   * @when It is closed without saving.
   * @then The focus is back on the button that opened it.
   */
  it("returns the focus to the button that opened the form", async () => {
    page();
    await openHistory();
    press("Correct", entry(/Night.*Ended/));

    press("Close without saving");

    await waitFor(() =>
      expect(within(entry(/Night.*Ended/)).getByRole("button", { name: "Correct" })).toHaveFocus(),
    );
  });

  /**
   * @given The Arabic portal.
   * @when A history is opened.
   * @then Its title and states are in Arabic.
   */
  it("speaks Arabic", async () => {
    usePreferencesStore.setState({ locale: "ar" });
    await i18next.changeLanguage("ar");
    page();

    const [button] = await screen.findAllByRole("button", { name: /Omar Nabil/ });
    fireEvent.click(button as HTMLElement);
    press("سجل الورديات", sidePanel());

    expect(await screen.findByRole("list", { name: "السجل" })).toHaveTextContent("منتهية");
    expect(sidePanel()).toHaveAccessibleName("سجل ورديات Omar Nabil");
  });
});
