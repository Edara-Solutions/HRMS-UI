import { afterEach, beforeEach, describe, expect, it, setSystemTime, spyOn } from "bun:test";

import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";

import { useCompanySession } from "@/shared/auth";
import { usePreferencesStore } from "@/shared/config";
import { i18next } from "@/shared/i18n";

import { clashProblem } from "../../../../test/clash-fixtures";
import { problemBody } from "../../../../test/operation-fakes";
import {
  assignmentPreviewBody,
  period,
  scheduledPerson,
  shiftIds,
  unscheduledPerson,
} from "../../../../test/shift-assignment-fixtures";
import * as layout from "../model/board-layout";
import {
  all,
  askedPeople,
  ASSIGN,
  chooseShift,
  happens,
  later,
  PEOPLE,
  planner,
  press,
  PREVIEW,
  renderPage,
  says,
  sent,
  shift,
} from "./page-harness";

const planned = period("night", "2027-01-03", "2027-01-09");
const assignment = (state: "SCHEDULED" | "ACTIVE", startsOn: string, endsOn: string | null) => ({
  publicId: planned.assignmentPublicId ?? "",
  shiftPublicId: shiftIds.night,
  shiftName: "Night",
  shiftNameLanguage: "en" as const,
  shiftSecondName: "ليلية",
  startsOn,
  endsOn,
  cycleStartsOn: null,
  state,
  cancelledAt: null,
});
/** Omar has a night week planned from Sunday 3 January. */
const omar = () =>
  scheduledPerson({
    periods: [period("office", "2026-12-27", "2027-01-02"), planned],
    assignments: [assignment("SCHEDULED", "2027-01-03", "2027-01-09")],
  });

/** One day of the board is 40 wide, and the track begins at the window's edge. */
const DAY = 40;
const measure = Element.prototype.getBoundingClientRect;
class Pointer extends MouseEvent {
  readonly pointerId = 1;
  readonly pointerType: string;
  constructor(type: string, init: PointerEventInit = {}) {
    super(type, init);
    this.pointerType = init.pointerType ?? "mouse";
  }
}

beforeEach(() => {
  setSystemTime(new Date("2026-12-29T09:00:00.000Z"));
  window.PointerEvent = Pointer as unknown as typeof PointerEvent;
  Element.prototype.getBoundingClientRect = function () {
    const width = this.hasAttribute("data-track") ? 28 * DAY : 0;
    return { left: 0, right: width, top: 0, bottom: 44, width, height: 44, x: 0, y: 0 } as DOMRect;
  };
});

afterEach(async () => {
  cleanup();
  setSystemTime();
  Element.prototype.getBoundingClientRect = measure;
  useCompanySession.getState().clearSession();
  usePreferencesStore.setState({ locale: "en", clock: "24h" });
  await i18next.changeLanguage("en");
});

async function board(setup: Parameters<typeof renderPage>[0] = {}) {
  const rendered = renderPage({
    search: "?view=board",
    people: [omar(), unscheduledPerson()],
    ...setup,
  });
  const grid = await screen.findByRole("grid");
  return { ...rendered, grid };
}

const track = (name: string) =>
  screen
    .getByRole("button", { name: `Assign Shift to ${name}` })
    .closest('[role="row"]')
    ?.querySelector("[data-track]") as HTMLElement;

/** The middle of a day, `at` days from Sunday 27 December. */
const x = (at: number) => at * DAY + DAY / 2;

function drag(name: string, from: number, to: number) {
  const row = track(name);
  fireEvent.pointerDown(row, { clientX: from, clientY: 20, button: 0 });
  fireEvent.pointerMove(row, { clientX: to, clientY: 20, buttons: 1 });
  return {
    drop: () => fireEvent.pointerUp(row, { clientX: to, clientY: 20 }),
  };
}

const panel = (name: string) =>
  screen.getByRole("complementary", {
    name: new RegExp(`^(Assign a Shift to|Move .+ for|Change the last day of .+ for) ${name}$`),
  });

describe("Reading the board", () => {
  /**
   * @given Someone on Office with a night week planned, and someone with nothing.
   * @when The board is opened.
   * @then Four weeks from Sunday are asked for, each row has its Shifts by name, and the other
   *   says there is no schedule.
   */
  it("draws each person's Shifts over four weeks", async () => {
    const { network, grid } = await board();

    expect(askedPeople(network)).toMatchObject({
      query: { from: "2026-12-27", to: "2027-01-23", pageSize: 200 },
    });
    expect(within(grid).getByRole("row", { name: /Omar Nabil/ })).toHaveTextContent("Office");
    expect(within(grid).getByRole("row", { name: /Omar Nabil/ })).toHaveTextContent("Night");
    expect(within(grid).getByRole("row", { name: /Mona Hassan/ })).toHaveTextContent("No schedule");
  });

  /**
   * @given The board.
   * @when Two weeks, later and today are chosen.
   * @then The window asked for follows.
   */
  it("moves by the weeks shown", async () => {
    const { network } = await board();

    press("2 weeks");
    await waitFor(() =>
      expect(askedPeople(network)).toMatchObject({ query: { to: "2027-01-09" } }),
    );
    press("Later");
    await waitFor(() =>
      expect(askedPeople(network)).toMatchObject({ query: { from: "2027-01-10" } }),
    );
    press("Today");
    await waitFor(() =>
      expect(askedPeople(network)).toMatchObject({ query: { from: "2026-12-27" } }),
    );
  });

  /**
   * @given A ticked person and an open form in the list.
   * @when The board is shown.
   * @then The tick and the form are still there, and back again in the list.
   */
  it("keeps ticks and the open form across the switch", async () => {
    renderPage({ people: [omar(), unscheduledPerson()] });
    const [tick] = await screen.findAllByRole("checkbox", { name: "Choose Omar Nabil" });
    fireEvent.click(tick as HTMLElement);
    const [assign] = screen.getAllByRole("button", { name: "Assign Shift to Mona Hassan" });
    fireEvent.click(assign as HTMLElement);

    press("Board");

    await screen.findByRole("grid");
    expect(screen.getByRole("checkbox", { name: "Choose Omar Nabil" })).toBeChecked();
    expect(panel("Mona Hassan")).toBeInTheDocument();
  });

  /**
   * @given Changes turned off.
   * @when A planned Shift is dragged.
   * @then Nothing opens, and the board says it is only for reading.
   */
  it("is read only without the right to assign", async () => {
    await board({ mode: "READ_ONLY" });

    drag("Omar Nabil", x(8), x(10)).drop();

    expect(screen.queryByRole("complementary")).not.toBeInTheDocument();
    fireEvent.pointerDown(track("Omar Nabil"), { clientX: x(8), clientY: 20, button: 0 });
    fireEvent.pointerUp(track("Omar Nabil"), { clientX: x(8), clientY: 20 });

    expect(announced()).toHaveTextContent("You can only look at the board.");
  });
});

describe("Who may plan on the board", () => {
  /**
   * @given A Shift Planner, who may assign and may not read the access policy.
   * @when They move a planned Shift on the board and save it.
   * @then The form opens as a move and the change is sent once, the policy never asked for.
   */
  it("lets a Shift Planner move a Shift", async () => {
    const { network } = await board({ permissions: planner });

    drag("Omar Nabil", x(8), x(10)).drop();

    expect(panel("Omar Nabil")).toHaveAccessibleName("Move Night for Omar Nabil");
    const save = screen.getByRole("button", { name: "Assign Shift" });
    await waitFor(() => expect(save).toBeEnabled(), later);
    fireEvent.click(save);
    await waitFor(() => expect(network.count(ASSIGN)).toBe(1));
    expect(network.count("GET /api/v1/company/access-policy")).toBe(0);
  });

  /**
   * @given Someone who may read Shifts and may not assign them.
   * @when They drag a planned Shift, and click an empty day.
   * @then No form opens, the board says it is only for reading and nothing is asked.
   */
  it("is read only for someone who may not assign", async () => {
    const { network } = await board({
      permissions: planner.filter((permission) => permission !== "company-shifts:assign"),
    });

    drag("Omar Nabil", x(8), x(10)).drop();
    fireEvent.pointerDown(track("Mona Hassan"), { clientX: x(8), clientY: 20, button: 0 });
    fireEvent.pointerUp(track("Mona Hassan"), { clientX: x(8), clientY: 20 });

    expect(screen.queryByRole("complementary")).not.toBeInTheDocument();
    expect(announced()).toHaveTextContent("You can only look at the board.");
    expect(network.count(PREVIEW)).toBe(0);
    expect(network.count(ASSIGN)).toBe(0);
  });
});

describe("Dragging on the board", () => {
  /**
   * @given A night week planned from 3 January.
   * @when It is dragged two days on and let go.
   * @then The form is titled as a move, holds the new dates and what it replaces, and does not
   *   speak of replacing some other Shift. Nothing is saved.
   */
  it("moves a planned Shift into the form", async () => {
    const { network } = await board();
    network.on(PREVIEW, () => ({
      status: 200,
      body: assignmentPreviewBody({
        periods: [
          period("office", "2026-12-27", "2027-01-04"),
          period("night", "2027-01-05", "2027-01-11", null),
          period("office", "2027-01-12"),
        ],
        replacedPublicIds: [planned.assignmentPublicId ?? ""],
      }),
    }));

    drag("Omar Nabil", x(8), x(10)).drop();

    expect(screen.getByRole("complementary")).toHaveAccessibleName("Move Night for Omar Nabil");
    await says("Office");
    expect(happens()).not.toHaveTextContent("replaces");
    await waitFor(() =>
      expect(sent(network, PREVIEW)).toMatchObject({
        body: {
          shiftPublicId: shiftIds.night,
          startsOn: "2027-01-05",
          endsOn: "2027-01-11",
          replacesPublicId: planned.assignmentPublicId,
        },
      }),
    );
    expect(
      network.calls.some(
        (call) => call.key.endsWith("/shift-assignments") && call.key.startsWith("POST"),
      ),
    ).toBe(false);
  });

  /**
   * @given A night week planned.
   * @when Its last day is dragged two days back.
   * @then The form, titled as a new last day, asks for the same first day with the earlier one.
   */
  it("shortens a last day", async () => {
    const { network } = await board();

    drag("Omar Nabil", 14 * DAY - 2, x(11)).drop();

    expect(screen.getByRole("complementary")).toHaveAccessibleName(
      "Change the last day of Night for Omar Nabil",
    );

    await waitFor(() =>
      expect(sent(network, PREVIEW)).toMatchObject({
        body: { startsOn: "2027-01-03", endsOn: "2027-01-07" },
      }),
    );
  });

  /**
   * @given Someone with nothing assigned.
   * @when Days are dragged across and a Shift is picked.
   * @then The form holds those days.
   */
  it("fills the form from the days selected", async () => {
    const { network } = await board();

    drag("Mona Hassan", x(9), x(7)).drop();
    await chooseShift(panel("Mona Hassan"), /Night/);

    await waitFor(() =>
      expect(sent(network, PREVIEW)).toMatchObject({
        body: { startsOn: "2027-01-03", endsOn: "2027-01-05" },
      }),
    );
  });

  /**
   * @given A finger on a planned Shift.
   * @when It swipes at once, and then holds before moving.
   * @then The swipe moves nothing; the held one is picked up and dropped into the form.
   */
  it("picks up after a hold on touch", async () => {
    await board();
    const row = track("Omar Nabil");
    const finger = (type: "pointerDown" | "pointerMove" | "pointerUp", at: number) =>
      fireEvent[type](row, { clientX: at, clientY: 20, button: 0, pointerType: "touch" });

    finger("pointerDown", x(8));
    finger("pointerMove", x(10));
    finger("pointerUp", x(10));
    expect(screen.queryByRole("complementary")).not.toBeInTheDocument();

    finger("pointerDown", x(8));
    await new Promise((done) => setTimeout(done, 400));
    finger("pointerMove", x(10));
    finger("pointerUp", x(10));

    expect(panel("Omar Nabil")).toBeInTheDocument();
  });

  /**
   * @given A drag under way, and a form opened by a drop.
   * @when Escape is pressed during the one, and "Put it back" on the other.
   * @then Nothing opens or stays, without a question.
   */
  it("restores with Escape and Put it back", async () => {
    await board();

    const held = drag("Omar Nabil", x(8), x(10));
    fireEvent.keyDown(window, { key: "Escape" });
    held.drop();
    expect(screen.queryByRole("complementary")).not.toBeInTheDocument();

    drag("Omar Nabil", x(8), x(10)).drop();
    press("Put it back", panel("Omar Nabil"));

    expect(screen.queryByRole("complementary")).not.toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  /**
   * @given Office running since before today, and days that have passed.
   * @when The one is dragged and a past day is pressed.
   * @then The reason is said, and nothing is moved.
   */
  it("says why something cannot move", async () => {
    await board();

    drag("Omar Nabil", x(1), x(4)).drop();

    expect(screen.queryByRole("complementary")).not.toBeInTheDocument();
    expect(screen.getByRole("status", { name: "Board" })).toHaveTextContent(
      "Past days cannot be changed.",
    );
  });

  /**
   * @given Someone whose own day is already the day after the Company's.
   * @when A day between the two is dragged from.
   * @then It is said to be past, by their day.
   */
  it("judges what is past by the person's own day", async () => {
    await board({ people: [{ ...omar(), today: "2026-12-30" }, unscheduledPerson()] });

    drag("Omar Nabil", x(2), x(4)).drop();

    expect(announced()).toHaveTextContent("Past days cannot be changed.");
  });

  /**
   * @given A press let go outside the board before it became a drag.
   * @when The pointer comes back with no button held.
   * @then Nothing is picked up.
   */
  it("forgets a press let go elsewhere", async () => {
    await board();
    const row = track("Omar Nabil");

    fireEvent.pointerDown(row, { clientX: x(8), clientY: 20, button: 0, buttons: 1 });
    fireEvent.pointerMove(row, { clientX: x(10), clientY: 20, buttons: 0 });
    fireEvent.pointerUp(row, { clientX: x(10), clientY: 20 });

    expect(screen.queryByRole("complementary")).not.toBeInTheDocument();
    expect(document.querySelector("[data-ghost]")).toBeNull();
  });

  /**
   * @given A drag escaped, whose shape is still gliding back.
   * @when The board is pressed again before it lands.
   * @then No shape is left on the board.
   */
  it("leaves no shape behind a press during the glide", async () => {
    const animate = Element.prototype.animate;
    const glides: { onfinish?: () => void }[] = [];
    Element.prototype.animate = (() => {
      const glide: { onfinish?: () => void } = {};
      glides.push(glide);
      return glide;
    }) as unknown as typeof Element.prototype.animate;
    await board();

    const held = drag("Omar Nabil", x(8), x(10));
    fireEvent.keyDown(window, { key: "Escape" });
    held.drop();
    fireEvent.pointerDown(track("Omar Nabil"), { clientX: x(8), clientY: 20, button: 0 });
    for (const glide of glides) glide.onfinish?.();
    Element.prototype.animate = animate;

    expect(glides).toHaveLength(1);
    expect(document.querySelector("[data-ghost]")).toBeNull();
  });

  /**
   * @given A move dropped into the form, and a save not yet answered.
   * @when Escape is pressed on the form.
   * @then The form stays, to say how the save went.
   */
  it("keeps the form while it saves", async () => {
    const { network } = await board();
    network.on(ASSIGN, () => new Promise(() => {}));
    drag("Omar Nabil", x(8), x(10)).drop();
    const save = screen.getByRole("button", { name: "Assign Shift" });
    await waitFor(() => expect(save).toBeEnabled(), later);
    fireEvent.click(save);
    await waitFor(() => expect(network.count(ASSIGN)).toBe(1));

    fireEvent.keyDown(panel("Omar Nabil"), { key: "Escape" });

    expect(panel("Omar Nabil")).toBeInTheDocument();
  });

  /**
   * @given Days dragged across into the form, with no Shift picked.
   * @when Someone else is chosen.
   * @then Nothing is asked: nothing was typed.
   */
  it("does not ask before leaving days only dragged across", async () => {
    await board();
    drag("Mona Hassan", x(7), x(9)).drop();

    press("Assign Shift to Omar Nabil");

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(panel("Omar Nabil")).toBeInTheDocument();
  });

  /**
   * @given A Shift already running.
   * @when Days are dragged across it.
   * @then The dates are shown beside the pointer, with why it is not moved.
   */
  it("shows the dates while choosing over a running Shift", async () => {
    await board({
      people: [
        scheduledPerson({
          periods: [period("night", "2026-12-27", "2027-01-23")],
          assignments: [assignment("ACTIVE", "2026-12-01", null)],
        }),
      ],
    });

    drag("Omar Nabil", x(3), x(5));
    const label = document.querySelector("[data-drag-label]");

    expect(label).toHaveTextContent("30 Dec");
    expect(label).toHaveTextContent("Already started");
    fireEvent.keyDown(window, { key: "Escape" });
  });

  /**
   * @given A night Shift with no last day, split by a temporary early week.
   * @when Its first piece is dragged by the far edge.
   * @then It is moved, not given a last day; only its last piece has an end to take.
   */
  it("takes a last day from the last piece only", async () => {
    const early = period("early", "2027-01-05", "2027-01-06");
    const { network } = await board({
      people: [
        scheduledPerson({
          periods: [
            period("office", "2026-12-27", "2027-01-02"),
            period("night", "2027-01-03", "2027-01-04"),
            early,
            period("night", "2027-01-07"),
          ],
          assignments: [
            assignment("SCHEDULED", "2027-01-03", null),
            {
              ...assignment("SCHEDULED", "2027-01-05", "2027-01-06"),
              publicId: early.assignmentPublicId ?? "",
              shiftPublicId: shiftIds.early,
              shiftName: "Early",
            },
          ],
        }),
      ],
    });

    drag("Omar Nabil", 9 * DAY - 2, x(10)).drop();
    await waitFor(() =>
      expect(sent(network, PREVIEW)).toMatchObject({ body: { startsOn: "2027-01-05" } }),
    );
    expect(sent(network, PREVIEW)).not.toHaveProperty("body.endsOn");

    press("Put it back", screen.getByRole("complementary"));
    drag("Omar Nabil", 28 * DAY - 2, x(25)).drop();
    await waitFor(() =>
      expect(sent(network, PREVIEW)).toMatchObject({
        body: { startsOn: "2027-01-03", endsOn: "2027-01-21" },
      }),
    );
  });

  /**
   * @given A planned Rotation moved onto a day that overlaps other work.
   * @when The day after is taken and saved.
   * @then The cycle date saved is the one that was previewed for that day.
   */
  it("saves the cycle date it previewed for the day after", async () => {
    const rotation = {
      ...shift(shiftIds.night, "Night", "ليلية"),
      repeats: "rotation",
    };
    const person = omar();
    const { network } = await board({
      shifts: [rotation],
      people: [
        {
          ...person,
          assignments: [
            { ...assignment("SCHEDULED", "2027-01-03", "2027-01-09"), cycleStartsOn: "2027-01-03" },
          ],
        },
      ],
    });
    const asked: { startsOn: string; cycleStartsOn: string }[] = [];
    network.on(PREVIEW, (input) => {
      const { body } = input as { body: (typeof asked)[number] };
      asked.push(body);
      return body.startsOn === "2027-01-05"
        ? { status: 422, body: problemBody(422, clashProblem(["startsOn"])) }
        : { status: 200, body: assignmentPreviewBody() };
    });
    network.on(ASSIGN, () => new Promise(() => {}));

    drag("Omar Nabil", x(8), x(10)).drop();
    fireEvent.click(await screen.findByRole("button", { name: /^Start on/ }, later));
    const save = screen.getByRole("button", { name: "Assign Shift" });
    await waitFor(() => expect(save).toBeEnabled(), later);
    fireEvent.click(save);
    await waitFor(() => expect(network.count(ASSIGN)).toBe(1));

    const previewed = asked.filter(({ startsOn }) => startsOn === "2027-01-06");
    expect(new Set(previewed.map(({ cycleStartsOn }) => cycleStartsOn)).size).toBe(1);
    expect(sent(network, ASSIGN)).toMatchObject({ body: previewed[0] as object });
  });

  /**
   * @given A drop whose preview is refused for overlapping work.
   * @when The answer comes.
   * @then The form explains it and the bar on the board is marked.
   */
  it("marks an overlap on the bar", async () => {
    const { network, grid } = await board();
    network.on(PREVIEW, () => ({
      status: 422,
      body: problemBody(422, clashProblem(["startsOn"])),
    }));

    drag("Omar Nabil", x(8), x(10)).drop();

    await within(panel("Omar Nabil")).findByRole("alert", undefined, later);
    expect(within(grid).getByRole("img", { name: "Would overlap other work" })).toBeInTheDocument();
  });
});

const cell = (name: RegExp) => screen.getByRole("gridcell", { name });
const key = (name: string, extra: KeyboardEventInit = {}) =>
  fireEvent.keyDown(document.activeElement as HTMLElement, { key: name, ...extra });
const announced = () => screen.getByRole("status", { name: "Board" });

describe("The board by keyboard", () => {
  /**
   * @given The board.
   * @when Arrows and Shift with arrows choose days, and Enter is pressed.
   * @then The focus follows, and the form holds the days.
   */
  it("chooses days and opens the form", async () => {
    const { network } = await board();
    cell(/^Omar Nabil, Tuesday 29 Dec/).focus();

    key("ArrowDown");
    expect(cell(/^Mona Hassan, Tuesday 29 Dec/)).toHaveFocus();
    key("ArrowRight");
    key("ArrowRight", { shiftKey: true });
    expect(announced()).toHaveTextContent("chosen");
    key("Enter");
    await chooseShift(panel("Mona Hassan"), /Night/);

    await waitFor(() =>
      expect(sent(network, PREVIEW)).toMatchObject({
        body: { startsOn: "2026-12-30", endsOn: "2026-12-31" },
      }),
    );
  });

  /**
   * @given A planned Shift under the cursor.
   * @when It is picked up with M, moved, given a longer end and dropped.
   * @then Each step is said, and the form holds the result.
   */
  it("picks up, moves and drops a planned Shift", async () => {
    const { network } = await board();
    cell(/^Omar Nabil, Tuesday 29 Dec/).focus();
    for (let step = 0; step < 5; step += 1) key("ArrowRight");

    key("m", { code: "KeyM" });
    expect(announced()).toHaveTextContent("Picked up Night");
    key("ArrowRight");
    key("ArrowRight", { shiftKey: true });
    key("Enter");

    await waitFor(() =>
      expect(sent(network, PREVIEW)).toMatchObject({
        body: { startsOn: "2027-01-04", endsOn: "2027-01-11" },
      }),
    );
    expect(panel("Omar Nabil")).toBeInTheDocument();
  });

  /**
   * @given A planned Shift picked up.
   * @when Escape is pressed.
   * @then It goes back and no form opens.
   */
  it("puts back with Escape", async () => {
    await board();
    cell(/^Omar Nabil, Tuesday 29 Dec/).focus();
    for (let step = 0; step < 5; step += 1) key("ArrowRight");
    key("m", { code: "KeyM" });
    key("ArrowRight");

    key("Escape");

    expect(announced()).toHaveTextContent("Put back.");
    expect(screen.queryByRole("complementary")).not.toBeInTheDocument();
  });

  /**
   * @given A reader in Arabic.
   * @when The left arrow is pressed.
   * @then The cursor goes a day later.
   */
  it("mirrors the arrows in Arabic", async () => {
    usePreferencesStore.setState({ locale: "ar" });
    await i18next.changeLanguage("ar");
    document.documentElement.dir = "rtl";
    await board();
    screen.getAllByRole("gridcell")[2]?.focus();

    key("ArrowLeft");

    expect(document.activeElement).toBe(screen.getAllByRole("gridcell")[3] as HTMLElement);
    document.documentElement.dir = "ltr";
  });

  /**
   * @given A night Shift begun today, with a last day.
   * @when M picks it up and an arrow is pressed.
   * @then The last day moves, and the form holds it.
   */
  it("changes the last day of a Shift begun today", async () => {
    const { network } = await board({
      people: [
        scheduledPerson({
          periods: [period("night", "2026-12-29", "2027-01-04")],
          assignments: [assignment("ACTIVE", "2026-12-29", "2027-01-04")],
        }),
      ],
    });
    cell(/^Omar Nabil, Tuesday 29 Dec/).focus();

    key("m", { code: "KeyM" });
    expect(announced()).toHaveTextContent("Picked up Night");
    key("ArrowRight");
    key("Enter");

    await waitFor(() =>
      expect(sent(network, PREVIEW)).toMatchObject({
        body: { startsOn: "2026-12-29", endsOn: "2027-01-05" },
      }),
    );
  });

  /**
   * @given A board of two people.
   * @when Its tab stops are counted, and X is pressed on a day.
   * @then There is one, and the person of that row is ticked, as the hint says.
   */
  it("has one tab stop, and ticks by a key", async () => {
    const { grid } = await board();

    const stops = [...grid.querySelectorAll<HTMLElement>("button, input")].filter(
      (element) => element.tabIndex >= 0,
    );
    expect(stops).toEqual([cell(/^Omar Nabil, Tuesday 29 Dec/)]);

    cell(/^Omar Nabil, Tuesday 29 Dec/).focus();
    key("x", { code: "KeyX" });

    expect(screen.getByRole("checkbox", { name: "Choose Omar Nabil" })).toBeChecked();
    expect(announced()).toHaveTextContent("Omar Nabil ticked");
    expect(screen.getByText(/X to tick/)).toBeInTheDocument();
  });

  /**
   * @given A form opened from a day of the board.
   * @when It is closed.
   * @then The focus is back on that day.
   */
  it("returns to the day it came from", async () => {
    await board();
    cell(/^Omar Nabil, Tuesday 29 Dec/).focus();
    key("ArrowRight");
    key("Enter");

    fireEvent.keyDown(panel("Omar Nabil"), { key: "Escape" });

    await waitFor(() => expect(cell(/^Omar Nabil, Wednesday 30 Dec/)).toHaveFocus());
  });

  /**
   * @given Someone with no schedule.
   * @when M is pressed on one of their days.
   * @then The board says there is no schedule there, not that something began.
   */
  it("says there is nothing to pick up on an empty day", async () => {
    await board();
    cell(/^Omar Nabil, Tuesday 29 Dec/).focus();
    key("ArrowDown");

    key("m", { code: "KeyM" });

    expect(announced()).toHaveTextContent("No schedule");
  });

  /**
   * @given A planned Shift whose last day is beyond another one that splits it.
   * @when M picks up its first piece.
   * @then The message offers moving and not changing the last day.
   */
  it("does not offer a last day that is on another piece", async () => {
    const early = period("early", "2027-01-05", "2027-01-06");
    await board({
      people: [
        scheduledPerson({
          periods: [
            period("night", "2027-01-03", "2027-01-04"),
            early,
            period("night", "2027-01-07"),
          ],
          assignments: [assignment("SCHEDULED", "2027-01-03", null)],
        }),
      ],
    });
    cell(/^Omar Nabil, Tuesday 29 Dec/).focus();
    for (let step = 0; step < 5; step += 1) key("ArrowRight");

    key("m", { code: "KeyM" });

    expect(announced()).toHaveTextContent("Picked up Night");
    expect(announced()).not.toHaveTextContent("last day");
  });

  /**
   * @given Someone who is hired next week.
   * @when Enter is pressed on a day between today and their hire date.
   * @then The board says they are not hired yet.
   */
  it("says a day before the hire date is not yet theirs", async () => {
    await board({ people: [scheduledPerson({ hireDate: "2027-01-05", periods: [] })] });
    cell(/^Omar Nabil, Tuesday 29 Dec/).focus();

    key("Enter");

    expect(announced()).toHaveTextContent("Not hired yet on that day.");
    expect(screen.queryByRole("complementary")).not.toBeInTheDocument();
  });

  /**
   * @given A day chosen by a screen reader, whose press does not move the focus first.
   * @when The form is closed.
   * @then The focus is on that day.
   */
  it("returns to a day chosen without the focus", async () => {
    await board();
    fireEvent.click(cell(/^Omar Nabil, Thursday 31 Dec/), { detail: 0 });

    fireEvent.keyDown(panel("Omar Nabil"), { key: "Escape" });

    await waitFor(() => expect(cell(/^Omar Nabil, Thursday 31 Dec/)).toHaveFocus());
  });
});

describe("The board on a phone", () => {
  const wide = window.matchMedia;
  beforeEach(() => {
    window.matchMedia = ((query: string) => ({
      matches: query.includes("max-width"),
      addEventListener() {},
      removeEventListener() {},
    })) as unknown as typeof window.matchMedia;
  });
  afterEach(() => {
    window.matchMedia = wide;
  });

  /**
   * @given A phone.
   * @when A planned Shift is dragged, and then a day tapped.
   * @then Two weeks are shown, nothing is moved, and the tap opens the form from that day.
   */
  it("reads two weeks and opens the form on a tap", async () => {
    const { network } = await board({ permissions: all });
    Element.prototype.getBoundingClientRect = () =>
      ({ left: 0, right: 14 * DAY, top: 0, bottom: 44, width: 14 * DAY, height: 44 }) as DOMRect;

    expect(askedPeople(network)).toMatchObject({ query: { to: "2027-01-09" } });
    drag("Omar Nabil", x(8), x(10)).drop();
    expect(screen.queryByRole("complementary")).not.toBeInTheDocument();

    const row = track("Mona Hassan");
    fireEvent.pointerDown(row, { clientX: x(4), clientY: 20, button: 0, pointerType: "touch" });
    fireEvent.pointerUp(row, { clientX: x(4), clientY: 20, pointerType: "touch" });
    // The form waits for the click, so that the same tap cannot land on it.
    expect(screen.queryByRole("complementary")).not.toBeInTheDocument();
    fireEvent.click(row);

    expect(panel("Mona Hassan")).toBeInTheDocument();
  });
});

describe("Drawing the board", () => {
  /**
   * @given A board of three people, the keyboard's place on the first.
   * @when The second one's planned week is moved and dropped, opening the form.
   * @then That row is drawn again, and the third, which nothing touched, is not.
   */
  it("draws again only the row that changed", async () => {
    const third = {
      ...unscheduledPerson(),
      publicId: "0c000000-0000-4000-8000-000000000003",
      name: "Sara Adel",
    };
    await board({ people: [unscheduledPerson(), omar(), third] });
    const drawn = spyOn(layout, "rowBars");

    drag("Omar Nabil", x(8), x(10)).drop();
    await says("Night");

    const names = drawn.mock.calls.map(([person]) => person.name);
    drawn.mockRestore();
    expect(names).toContain("Omar Nabil");
    expect(names).not.toContain("Sara Adel");
  });

  /**
   * @given The board drawn for these weeks.
   * @when Later is pressed and the answer has not come.
   * @then The names stay, and no one is said to have no schedule for days not yet read.
   */
  it("says nothing of days not yet read", async () => {
    const { network, grid } = await board({ people: [omar()] });
    network.on(PEOPLE, () => new Promise(() => {}));

    press("Later");

    const row = () => within(grid).getByRole("row", { name: "Omar Nabil" });
    await waitFor(() =>
      expect(within(row()).getByRole("img", { name: "Loading people" })).toBeInTheDocument(),
    );
    expect(row()).not.toHaveTextContent("No schedule");
    expect(screen.queryByRole("gridcell", { name: /No schedule/ })).not.toBeInTheDocument();
  });

  /**
   * @given Bars of different patterns.
   * @when The board is read.
   * @then A legend names them, since a bar cannot be pointed at.
   */
  it("explains the patterns", async () => {
    await board();

    const legend = screen.getByRole("list", { name: "Patterns" });

    expect(legend).toHaveTextContent("Day Shift");
    expect(legend).toHaveTextContent("Night Shift");
    expect(legend).toHaveTextContent("Rotation");
  });
});
