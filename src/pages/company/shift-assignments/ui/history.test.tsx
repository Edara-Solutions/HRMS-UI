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
  peopleSchedulesBody,
  period,
  scheduledIds,
  scheduledPerson,
  shiftIds,
  unscheduledPerson,
} from "../../../../test/shift-assignment-fixtures";
import { hoursList, storedHours } from "../../../../test/shift-hours-fixtures";
import {
  all,
  choose,
  chooseShift,
  later,
  PEOPLE,
  pickDate,
  planner,
  press,
  renderPage,
  shift,
  turnChangesOff,
  twoShifts,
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
const HOURS = "GET /api/v1/company/shifts/{shiftPublicId}/hours";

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
    chosenEndsOn: endsOn,
    cycleStartsOn: null as string | null,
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
const shiftKey = (publicId: string) =>
  publicId === shiftIds.office ? "office" : publicId === shiftIds.night ? "night" : "early";
/** A four day Rotation, which the Early fixtures stand for. */
const rota = {
  ...shift(shiftIds.early, "Early", "مبكرة"),
  repeats: "rotation",
  days: twoShifts[0]!.days.slice(3, 7),
};

interface Asked {
  body: {
    replacesPublicId?: string;
    assignment?: { shiftPublicId: string; startsOn: string; endsOn?: string };
  };
}

/** What would apply for the request made: the replaced record gives way to what was asked. */
const answer = (items: typeof assignments) => (input: unknown) => {
  const { body } = input as Asked;
  const old = items.find((item) => item.publicId === body.replacesPublicId);
  const asked = body.assignment;
  return {
    status: 200,
    body: {
      currentPeriods: old ? [period(shiftKey(old.shiftPublicId), old.startsOn, old.endsOn)] : [],
      periods: asked
        ? [period(shiftKey(asked.shiftPublicId), asked.startsOn, asked.endsOn ?? null, null)]
        : [],
      replacedPublicIds: old ? [old.publicId] : [],
      notified: told,
    },
  };
};
/** A Rotation's hours over time, one set for each length it has had. */
const cycles = (...lengths: number[]) => {
  const sets = lengths.map((length, index) =>
    storedHours(index + 1, {
      days: Array.from({ length }, () => ({ kind: "off" as const })),
      startsOn: `2026-0${index + 1}-01`,
    }),
  );
  return hoursList(
    sets,
    sets.map((set) => [set.startsOn, null, set]),
  );
};
const rotaItems = () => [
  { ...record(6, "early", "2026-12-10", null, "ACTIVE"), cycleStartsOn: "2026-12-10" },
];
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

interface Given {
  items?: typeof assignments;
  shifts?: typeof twoShifts;
  today?: string;
}

function page(permissions = hr, search = "", given: Given = {}) {
  const { items = assignments, shifts, today = "2026-12-29" } = given;
  const rendered = renderPage({
    permissions,
    search,
    shifts,
    people: [scheduledPerson({ today }), unscheduledPerson()],
  });
  const { network } = rendered;
  const ok = (body: unknown) => () => ({ status: 200, body });
  network.on(HOURS, ok(cycles(4)));
  network.on(HISTORY, ok({ items, periods: [] }));
  network.on(DAYS, ok(daysPage([dayChange(9, "2026-12-15")])));
  network.on(PREVIEW, answer(items));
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
  const { addedByCorrection: _added, corrected: _corrected, ...rest } = item;
  const { chosenEndsOn: _chosen, ...written }: Record<string, unknown> = rest;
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
   * @given A link that names someone whose record is to be corrected.
   * @when The page opens on it.
   * @then Their history is open, and the address no longer names them.
   */
  it("opens the history of the person a link names", async () => {
    const { router } = page(hr, `?history=${scheduledIds.omar}`);

    await screen.findByRole("list", { name: "History" });

    expect(sidePanel().getAttribute("aria-label")).toContain("Omar Nabil");
    await waitFor(() => expect(router.state.location.search).toEqual({}));
  });

  /**
   * @given A link naming someone who is past the first page of the people it finds.
   * @when The page opens on it.
   * @then Their history is still opened.
   */
  it("finds the person a link names beyond the first page", async () => {
    const { network } = page(hr, `?history=${scheduledIds.omar}`);
    const people = [scheduledPerson(), unscheduledPerson()];
    const answered = peopleSchedulesBody(people);
    network.on(PEOPLE, (input) => {
      const asked = (input as { query: { page: number } }).query.page;
      return {
        status: 200,
        body: {
          ...answered,
          items: answered.items.filter(
            ({ publicId }) => (publicId === scheduledIds.omar) === (asked === 2),
          ),
          meta: { ...answered.meta, page: asked, totalPages: 2 },
        },
      };
    });

    await screen.findByRole("list", { name: "History" });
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

    await pickDate("From date", 0, /^Sunday,? 8 November 2026$/);
    await waitFor(
      () => expect(effect()).toHaveTextContent("1 Nov 2026 – 7 Nov 2026: Night → No schedule"),
      later,
    );
    expect(effect()).toHaveTextContent("Omar Nabil will be notified in the portal.");
    expect(save()).toBeDisabled();
    giveReason();
    fireEvent.click(save());

    expect(await screen.findByText("The correction was saved.")).toHaveFocus();
    expect(sentBody(network, PREVIEW)).not.toHaveProperty("reason");
    expect(sentBody(network, CORRECT)).toEqual({
      replacesPublicId: id(2),
      assignment: { shiftPublicId: shiftIds.night, startsOn: "2026-11-08", endsOn: "2026-11-30" },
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
    await waitFor(() => expect(effect()).toHaveTextContent("Night → No schedule"), later);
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

    const [other] = screen.getAllByRole("button", { name: "Assign Shift to Mona Hassan" });
    fireEvent.click(other as HTMLElement);

    expect(await screen.findByRole("dialog", { name: "Discard this change?" })).toBeInTheDocument();
  });

  /**
   * @given A reason typed into a correction.
   * @when The way back to assigning is looked for.
   * @then There is none until the correction is closed.
   */
  it("offers no way back to assigning while a form is open", async () => {
    page();
    await openHistory();
    press("Remove", entry(/Night.*Ended/));
    giveReason();

    expect(screen.queryByRole("button", { name: "Back to assigning" })).not.toBeInTheDocument();
    press("Close without saving");

    expect(screen.getByRole("button", { name: "Back to assigning" })).toBeInTheDocument();
  });

  /**
   * @given A save the server cannot confirm.
   * @when It has failed.
   * @then The history is read again, as it may have been written.
   */
  it("reads the history again after a failed save", async () => {
    const { network } = page();
    network.on(CORRECT, () => ({ status: 500, body: problemBody(500) }));
    await openHistory();
    press("Remove", entry(/Night.*Ended/));
    giveReason();
    await waitFor(() => expect(save()).toBeEnabled(), later);

    fireEvent.click(save());

    await waitFor(() => expect(network.count(HISTORY)).toBe(2), later);
  });

  /**
   * @given A save refused because their Shifts changed meanwhile.
   * @when The effect has been read again.
   * @then It says so, and can be saved without another edit.
   */
  it("can be saved again after a conflict once previewed afresh", async () => {
    const { network } = page();
    network.on(CORRECT, () => ({ status: 409, body: problemBody(409) }));
    await openHistory();
    press("Remove", entry(/Night.*Ended/));
    giveReason();
    await waitFor(() => expect(save()).toBeEnabled(), later);

    fireEvent.click(save());

    expect(await screen.findByText(/Their Shifts changed meanwhile/)).toBeInTheDocument();
    await waitFor(() => expect(save()).toBeEnabled(), later);
    expect(network.count(PREVIEW)).toBe(2);
    expect(effect()).toHaveTextContent("Night → No schedule");
  });

  /**
   * @given A cancellation refused because their Shifts changed meanwhile.
   * @when The effect has been read again.
   * @then It can be confirmed again.
   */
  it("can cancel again after a conflict once previewed afresh", async () => {
    const { network } = page();
    network.on(CANCEL, () => ({ status: 409, body: problemBody(409) }));
    await openHistory();
    press("Cancel this plan");
    const confirm = () => screen.getByRole("button", { name: "Cancel the plan" });
    await waitFor(() => expect(confirm()).toBeEnabled());

    fireEvent.click(confirm());

    expect(await screen.findByText(/Their Shifts changed meanwhile/)).toBeInTheDocument();
    await waitFor(() => expect(confirm()).toBeEnabled(), later);
  });

  /**
   * @given A Shift already in force on the days asked for.
   * @when It is added as a forgotten one.
   * @then It says there is nothing to save, and cannot be saved.
   */
  it("does not add what is already there", async () => {
    const { network } = page();
    const same = [period("night", "2026-12-07")];
    network.on(PREVIEW, () => ({
      status: 200,
      body: { currentPeriods: same, periods: same, replacedPublicIds: [], notified: told },
    }));
    await openHistory();
    press("Add a forgotten Shift");
    await chooseShift(sidePanel(), /Night/);
    await pickDate("From date", 0, /^Monday,? 7 December 2026$/);
    giveReason();

    await waitFor(() => expect(effect()).toHaveTextContent("there is nothing to save"), later);
    expect(save()).toBeDisabled();
  });

  /**
   * @given A forgotten Shift being added.
   * @when Its first day is picked.
   * @then Only days before the person's today can be.
   */
  it("limits the first day of a forgotten Shift to the past", async () => {
    page();
    await openHistory();
    press("Add a forgotten Shift");

    press("From date");

    const calendar = screen.getByRole("dialog");
    const day = (name: RegExp) => within(calendar).getByRole("button", { name });
    expect(day(/^Monday,? 28 December 2026$/)).toBeEnabled();
    expect(day(/^Tuesday,? 29 December 2026$/)).toBeDisabled();
  });

  /**
   * @given A Shift whose removal would put them back on a deleted one.
   * @when Its removal is previewed.
   * @then That is the reason given.
   */
  it("says why a removal would bring back a deleted Shift", async () => {
    const { network } = page();
    network.on(PREVIEW, () => ({
      status: 422,
      body: problemBody(422, { invalidParams: ["replacesPublicId"] }),
    }));
    await openHistory();

    press("Remove", entry(/Night.*Ended/));

    expect(
      await screen.findByText(/back on a Shift that has been deleted/, undefined, later),
    ).toBeInTheDocument();
  });

  /**
   * @given A correction saved.
   * @when What the page still holds is looked at.
   * @then The reason is not among it.
   */
  it("lets go of the reason once saved", async () => {
    const { queries } = page();
    await openHistory();
    press("Remove", entry(/Night.*Ended/));
    giveReason("Typed reason canary");
    await waitFor(() => expect(save()).toBeEnabled(), later);
    fireEvent.click(save());
    await screen.findByText("The correction was saved.");

    await waitFor(() =>
      expect(
        JSON.stringify(
          queries
            .getMutationCache()
            .getAll()
            .map((one) => one.state.variables),
        ),
      ).not.toContain("Typed reason canary"),
    );
  });

  /**
   * @given A past Shift with a last day.
   * @when The last day is cleared, or moved into the future.
   * @then The request has none, or has the new one.
   */
  it.each([
    ["cleared", undefined],
    ["in the future", "2027-01-05"],
  ] as const)("sends a last day %s", async (_case, endsOn) => {
    const { network } = page();
    await openHistory();
    press("Correct", entry(/Night.*Ended/));

    if (endsOn) await pickDate("To date", 2, /^Tuesday,? 5 January 2027$/);
    else {
      press("To date");
      press("Clear", screen.getByRole("dialog"));
      press("Apply date", screen.getByRole("dialog"));
    }
    giveReason();
    await waitFor(() => expect(save()).toBeEnabled(), later);
    fireEvent.click(save());

    await screen.findByText("The correction was saved.");
    expect(sentBody(network, CORRECT)).toEqual({
      replacesPublicId: id(2),
      assignment: {
        shiftPublicId: shiftIds.night,
        startsOn: "2026-11-01",
        ...(endsOn && { endsOn }),
      },
      reason: "Entered by mistake",
    });
  });

  /**
   * @given An open history.
   * @when The right to assign is taken away, the right to correct being kept.
   * @then The history says access is needed, and no correction is offered.
   */
  it("offers no correction without the right to assign", async () => {
    page();
    await openHistory();

    act(() =>
      useCompanySession.getState().setSession(
        companySessionFixture({
          permissions: hr.filter((permission) => permission !== "company-shifts:assign"),
        }),
      ),
    );

    await waitFor(
      () => expect(sidePanel()).toHaveTextContent("You need access to assign Shifts."),
      later,
    );
    expect(screen.queryByRole("button", { name: "Correct" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Add a forgotten Shift" })).not.toBeInTheDocument();
  });

  /**
   * @given A person whose today is a day ahead of the reader's.
   * @when Their history is read.
   * @then What began before their today is corrected, and what begins on it is not.
   */
  it("goes by the person's own today", async () => {
    page(hr, "", {
      today: "2026-12-30",
      items: [
        record(7, "office", "2026-12-29", "2026-12-29", "ENDED"),
        record(8, "night", "2026-12-30", null, "ACTIVE"),
      ],
    });

    await openHistory();

    expect(within(entry(/Office/)).getByRole("button", { name: "Correct" })).toBeInTheDocument();
    expect(
      within(entry(/Night/)).queryByRole("button", { name: "Correct" }),
    ).not.toBeInTheDocument();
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
   * @given A Rotation whose cycle began on its first day.
   * @when Its first day is moved before that, or after it.
   * @then Day 1 is said, and moved back by whole cycles when needed, so that no day shifts.
   */
  it.each([
    ["earlier", /^Thursday,? 3 December 2026$/, "2026-12-03", "2 Dec 2026", "2026-12-02"],
    ["later", /^Tuesday,? 15 December 2026$/, "2026-12-15", "10 Dec 2026", undefined],
  ] as const)(
    "keeps the cycle of a Rotation moved %s",
    async (_case, day, startsOn, said, cycleStartsOn) => {
      const items = [
        { ...record(6, "early", "2026-12-10", null, "ACTIVE"), cycleStartsOn: "2026-12-10" },
      ];
      const { network } = page(hr, "", { items, shifts: [...twoShifts, rota] });
      await openHistory();
      press("Correct", entry(/Early/));
      await screen.findByRole("radio", { name: /Early/ });

      await pickDate("From date", 0, day);

      await waitFor(
        () => expect(effect()).toHaveTextContent(`Day 1 of the Rotation is ${said}.`),
        later,
      );
      expect(sentBody(network, PREVIEW)).toEqual({
        replacesPublicId: id(6),
        assignment: {
          shiftPublicId: shiftIds.early,
          startsOn,
          ...(cycleStartsOn && { cycleStartsOn }),
        },
      });
    },
  );

  /**
   * @given A deleted Rotation, whose length can no longer be read.
   * @when Its first day is moved before Day 1.
   * @then It says why this cannot be done, and nothing is asked.
   */
  it("does not move a deleted Rotation before its Day 1", async () => {
    const items = [
      { ...record(6, "early", "2026-12-10", null, "ACTIVE"), cycleStartsOn: "2026-12-10" },
    ];
    const { network } = page(hr, "", { items });
    await openHistory();
    press("Correct", entry(/Early/));
    await screen.findByText(/has been deleted/);

    await pickDate("From date", 0, /^Thursday,? 3 December 2026$/);

    expect(effect()).toHaveTextContent("cannot be moved before Day 1 of its cycle, 10 Dec 2026");
    expect(network.count(PREVIEW)).toBe(0);
  });

  /**
   * @given An open correction, and a save that fails while the history cannot be read either.
   * @when Both have failed.
   * @then The form stays as it was typed.
   */
  it("keeps the form when the history cannot be read again", async () => {
    const { network } = page();
    await openHistory();
    press("Remove", entry(/Night.*Ended/));
    giveReason();
    await waitFor(() => expect(save()).toBeEnabled(), later);
    network.on(CORRECT, () => ({ status: 500, body: problemBody(500) }));
    network.on(HISTORY, () => ({ status: 500, body: problemBody(500) }));

    fireEvent.click(save());

    await waitFor(() => expect(network.count(HISTORY)).toBe(2), later);
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(reason()).toHaveValue("Entered by mistake");
  });

  /**
   * @given A Rotation in force, and the server showing no different Shift for any day.
   * @when The same Rotation is added inside its own days.
   * @then It can be saved, as its cycle starts again there.
   */
  it("adds the same Rotation inside its own days", async () => {
    const { network } = page(hr, "", { shifts: [...twoShifts, rota] });
    const same = [period("early", "2026-12-07")];
    network.on(PREVIEW, () => ({
      status: 200,
      body: { currentPeriods: same, periods: same, replacedPublicIds: [], notified: told },
    }));
    await openHistory();
    press("Add a forgotten Shift");
    await chooseShift(sidePanel(), /Early/);
    await pickDate("From date", 0, /^Monday,? 7 December 2026$/);
    giveReason();

    await waitFor(() => expect(save()).toBeEnabled(), later);
    expect(effect()).not.toHaveTextContent("there is nothing to save");
  });

  /**
   * @given A last day after which the work would overlap other work.
   * @when It is previewed.
   * @then The overlap is explained, and the last day is not blamed.
   */
  it("explains an overlap named at the last day", async () => {
    const { network } = page();
    network.on(PREVIEW, () => ({
      status: 409,
      body: problemBody(409, clashProblem(["assignment/endsOn"])),
    }));
    await openHistory();
    press("Correct", entry(/Night.*Ended/));
    await screen.findByRole("radio", { name: /Office/ });

    await chooseShift(sidePanel(), /Office/);

    expect(await screen.findByRole("alert", undefined, later)).toHaveTextContent("Omar Nabil");
    expect(sidePanel()).not.toHaveTextContent("This last day was not accepted.");
  });

  /**
   * @given A Rotation that already starts on a day, for good, its cycle beginning there or earlier.
   * @when The same Rotation is added from that day, for good or to a last day.
   * @then Only an identical one has nothing to save.
   */
  it.each([
    ["the same", "2026-12-07", undefined, false],
    ["another cycle", "2026-12-06", undefined, true],
    ["another last day", "2026-12-07", /^Thursday,? 10 December 2026$/, true],
  ] as const)("adds a Rotation already there: %s", async (_case, cycleStartsOn, to, allowed) => {
    const items = [{ ...record(6, "early", "2026-12-07", null, "ACTIVE"), cycleStartsOn }];
    const { network } = page(hr, "", { items, shifts: [...twoShifts, rota] });
    const same = [period("early", "2026-12-07")];
    network.on(PREVIEW, () => ({
      status: 200,
      body: { currentPeriods: same, periods: same, replacedPublicIds: [], notified: told },
    }));
    await openHistory();
    press("Add a forgotten Shift");
    await chooseShift(sidePanel(), /Early/);
    await pickDate("From date", 0, /^Monday,? 7 December 2026$/);
    if (to) await pickDate("To date", 0, to);
    giveReason();

    await waitFor(() => expect(effect()).not.toHaveTextContent(/Checking|Change something/), later);
    await waitFor(() => expect(network.count(PREVIEW)).toBeGreaterThan(0), later);
    if (allowed) await waitFor(() => expect(save()).toBeEnabled(), later);
    else {
      await waitFor(() => expect(effect()).toHaveTextContent("there is nothing to save"), later);
      expect(save()).toBeDisabled();
    }
  });

  /**
   * @given A Rotation whose cycle has been 4 days and 6 days long.
   * @when Its first day is moved before Day 1.
   * @then The cycle goes back by a length both divide.
   */
  it("moves a Rotation back by every length it has had", async () => {
    const { network } = page(hr, "", { items: rotaItems(), shifts: [...twoShifts, rota] });
    network.on(HOURS, () => ({ status: 200, body: cycles(4, 6) }));
    await openHistory();
    press("Correct", entry(/Early/));
    await screen.findByRole("radio", { name: /Early/ });

    await pickDate("From date", 0, /^Thursday,? 3 December 2026$/);

    await waitFor(
      () => expect(effect()).toHaveTextContent("Day 1 of the Rotation is 28 Nov 2026."),
      later,
    );
    expect(sentBody(network, PREVIEW)).toMatchObject({
      assignment: { cycleStartsOn: "2026-11-28" },
    });
  });

  /**
   * @given A Rotation whose hours over time cannot be read.
   * @when Its first day is moved before Day 1.
   * @then It says why this cannot be done, and nothing is asked.
   */
  it("does not guess a Rotation's lengths", async () => {
    const { network } = page(hr, "", { items: rotaItems(), shifts: [...twoShifts, rota] });
    network.on(HOURS, () => ({ status: 500, body: problemBody(500) }));
    await openHistory();
    press("Correct", entry(/Early/));
    await screen.findByRole("radio", { name: /Early/ });

    await pickDate("From date", 0, /^Thursday,? 3 December 2026$/);

    await waitFor(
      () => expect(effect()).toHaveTextContent("cannot be moved before Day 1 of its cycle"),
      later,
    );
    expect(network.count(PREVIEW)).toBe(0);
  });

  /**
   * @given A Rotation moved before its Day 1.
   * @when The workspace turns read-only.
   * @then The Rotation is not called deleted.
   */
  it("does not call a Rotation deleted when changes are turned off", async () => {
    const rendered = page(hr, "", { items: rotaItems(), shifts: [...twoShifts, rota] });
    await openHistory();
    press("Correct", entry(/Early/));
    await screen.findByRole("radio", { name: /Early/ });
    await pickDate("From date", 0, /^Thursday,? 3 December 2026$/);

    await turnChangesOff(rendered);

    await waitFor(() => expect(screen.queryByRole("radio")).not.toBeInTheDocument());
    expect(sidePanel()).not.toHaveTextContent("has been deleted");
  });

  /**
   * @given A forgotten Shift filled in and ready.
   * @when The right to assign, and only that, is taken away.
   * @then The form stays, cannot be saved, and nothing more is previewed.
   */
  it("keeps a filled form that can no longer be saved without the right to assign", async () => {
    const { network } = page();
    await openHistory();
    press("Add a forgotten Shift");
    await chooseShift(sidePanel(), /Night/);
    await pickDate("From date", 0, /^Monday,? 7 December 2026$/);
    giveReason();
    await waitFor(() => expect(save()).toBeEnabled(), later);
    const asked = network.count(PREVIEW);

    act(() =>
      useCompanySession.getState().setSession(
        companySessionFixture({
          permissions: hr.filter((permission) => permission !== "company-shifts:assign"),
        }),
      ),
    );

    await waitFor(() => expect(save()).toBeDisabled());
    await new Promise((resolve) => setTimeout(resolve, 600));
    expect(reason()).toHaveValue("Entered by mistake");
    expect(network.count(PREVIEW)).toBe(asked);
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

describe("Correcting a Shift that employment dates shortened", () => {
  const shortened = (chosenEndsOn: string | null) => [
    { ...record(11, "night", "2026-11-01", "2026-12-20", "ENDED"), chosenEndsOn },
  ];
  const stops = "Stops earlier because of this person's employment dates.";
  const toDate = () => screen.getByRole("button", { name: /To date/ });

  async function correcting(chosenEndsOn: string | null) {
    const rendered = page(hr, "", { items: shortened(chosenEndsOn) });
    await openHistory();
    press("Correct", entry(/Night/));
    await screen.findByRole("radio", { name: /Office/ });
    return rendered;
  }

  async function saved(network: ReturnType<typeof page>["network"]) {
    giveReason();
    await waitFor(() => expect(save()).toBeEnabled(), later);
    fireEvent.click(save());
    await screen.findByText("The correction was saved.");
    return sentBody(network, CORRECT);
  }

  /**
   * @given A shortened Shift, and an ordinary one.
   * @when The history is read.
   * @then Only the shortened one says that employment dates stop it earlier.
   */
  it("says in the history that it stops earlier", async () => {
    page(hr, "", {
      items: [...shortened(null), record(3, "office", "2026-12-21", null, "ACTIVE")],
    });

    await openHistory();

    expect(entry(/Night/)).toHaveTextContent(stops);
    expect(entry(/Office/)).not.toHaveTextContent(stops);
  });

  /**
   * @given A shortened Shift with a chosen last day.
   * @when Its Shift is changed.
   * @then The form started from the chosen day, and it is sent back.
   */
  it("sends the chosen last day back", async () => {
    const { network } = await correcting("2027-01-31");
    expect(toDate()).toHaveTextContent("31 Jan 2027");

    await chooseShift(sidePanel(), /Office/);

    expect(await saved(network)).toMatchObject({
      replacesPublicId: id(11),
      assignment: { shiftPublicId: shiftIds.office, endsOn: "2027-01-31" },
    });
  });

  /**
   * @given A shortened Shift with no chosen last day.
   * @when Its first day is moved.
   * @then The form shows no last day, and none is sent.
   */
  it("keeps no last day when none was chosen", async () => {
    const { network } = await correcting(null);
    expect(toDate()).toHaveTextContent("No last day");

    await pickDate("From date", 0, /^Sunday,? 8 November 2026$/);

    expect(await saved(network)).toEqual({
      replacesPublicId: id(11),
      assignment: { shiftPublicId: shiftIds.night, startsOn: "2026-11-08" },
      reason: "Entered by mistake",
    });
  });

  /**
   * @given A shortened Shift.
   * @when Another last day is picked.
   * @then That one is sent.
   */
  it("sends a last day that was changed", async () => {
    const { network } = await correcting("2027-01-31");

    await pickDate("To date", 0, /^Friday,? 15 January 2027$/);

    expect(await saved(network)).toMatchObject({ assignment: { endsOn: "2027-01-15" } });
  });

  /**
   * @given A last day the server does not take.
   * @when It is previewed.
   * @then The reason is said at the last day, and nothing can be saved.
   */
  it("says at the last day why it was not taken", async () => {
    const { network } = await correcting("2027-01-31");
    network.on(PREVIEW, () => ({
      status: 422,
      body: problemBody(422, { invalidParams: ["assignment/endsOn"] }),
    }));

    await pickDate("To date", 0, /^Friday,? 15 January 2027$/);
    giveReason();

    const said = await screen.findByText(/after this person's employment ends/, undefined, later);
    expect(said.parentElement).toContainElement(toDate());
    expect(effect()).not.toContainElement(said);
    expect(screen.getAllByText(/after this person's employment ends/)).toHaveLength(1);
    expect(save()).toBeDisabled();
  });

  /**
   * @given A shortened Shift.
   * @when It is removed.
   * @then Only the record to remove is sent.
   */
  it("is removed as any other", async () => {
    const { network } = page(hr, "", { items: shortened("2027-01-31") });
    await openHistory();

    press("Remove", entry(/Night/));

    expect(await saved(network)).toEqual({
      replacesPublicId: id(11),
      reason: "Entered by mistake",
    });
  });
});
