import { afterEach, beforeEach, describe, expect, it, setSystemTime, vi } from "bun:test";

import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";

import { useCompanySession } from "@/shared/auth";
import { usePreferencesStore } from "@/shared/config";
import { i18next } from "@/shared/i18n";

import { problemBody } from "../../../../test/operation-fakes";
import { operationNetwork } from "../../../../test/operation-request-mock";
import {
  type FixtureDay,
  period,
  scheduleDays,
  schedulePerson,
} from "../../../../test/schedule-fixtures";
import { queryOf, renderSchedule } from "../../../../test/schedule-harness";
import type { MyScheduleSearch } from "../model/search";
import { MySchedulePage } from "./my-schedule-page";

const holiday = { name: "Labour Day", nameLanguage: "en" as const, secondName: "عيد العمال" };

type Change = (date: string) => Partial<FixtureDay>;

const week: Change = (date) => {
  if (date === "2027-04-28")
    return { changed: true, place: "remote", periods: [period(date, "10:00", "18:00")] };
  if (date === "2027-04-29") return { holidays: [holiday] };
  if (date === "2027-04-30") return { kind: "day-off" };
  if (date === "2027-05-01") return { kind: "no-schedule", branch: null };
  if (date === "2027-05-02") return { kind: "outside-employment", branch: null };
  if (date === "2027-05-03")
    return {
      periods: [period(date, "22:00", "06:00")],
      corrected: true,
      clockChanged: true,
    };
  return {};
};

function show(search: MyScheduleSearch = {}, change: Change = week, failing = false) {
  const network = operationNetwork.install();
  const answers = { unread: 0, failing };
  network.on("GET /api/v1/company/me/schedule", (input) => {
    if (answers.failing) return { status: 500, body: problemBody(500) };
    const { from, to } = queryOf(input);
    return {
      status: 200,
      body: { ...schedulePerson, from, to, days: scheduleDays(from, to, change) },
    };
  });
  network.on("GET /api/v1/company/notifications/unread-count", () => ({
    status: 200,
    body: { unreadCount: answers.unread },
  }));
  const view = renderSchedule<MyScheduleSearch>(search, (now, onSearch) => (
    <MySchedulePage search={now} onSearch={onSearch} />
  ));
  const asked = () =>
    network.calls
      .filter((call) => call.key === "GET /api/v1/company/me/schedule")
      .map((call) => queryOf(call.input));
  return { ...view, answers, asked };
}

const chosen = () => screen.getByRole("region", { name: "The chosen day" });
const calendar = () => screen.getByRole("group", { name: "The week" });
const dayButton = (date: RegExp) => within(calendar()).getByRole("button", { name: date });

beforeEach(async () => {
  setSystemTime(new Date("2027-04-27T11:20:00Z"));
  await i18next.changeLanguage("en");
});

/** The sizes jsdom has none of, and the page looks at to see what its calendar has room for. */
const measures = ["clientHeight", "scrollWidth", "getBoundingClientRect"] as const;

/** A calendar that is laid out, its words too wide for their blocks or its two blocks touching. */
function laidOut({ narrow = false, touching = false, overTimes = false }) {
  const own = HTMLElement.prototype;
  Object.defineProperty(own, "clientHeight", { configurable: true, get: () => 288 });
  Object.defineProperty(own, "scrollWidth", {
    configurable: true,
    get(this: HTMLElement) {
      const over = narrow ? "data-words" : overTimes ? "data-time" : null;
      return over && this.hasAttribute(over) ? 1 : 0;
    },
  });
  Object.defineProperty(own, "getBoundingClientRect", {
    configurable: true,
    value(this: HTMLElement) {
      const blocks = [...(this.closest("[data-column]")?.querySelectorAll("[data-block]") ?? [])];
      const top = Math.max(0, blocks.indexOf(this)) * 100;
      const bottom = this.hasAttribute("data-column") ? 288 : top + (touching ? 120 : 50);
      return { top, bottom, left: 0, right: 0, width: 0, height: bottom - top };
    },
  });
}

afterEach(() => {
  for (const measure of measures) Reflect.deleteProperty(HTMLElement.prototype, measure);
  cleanup();
  vi.restoreAllMocks();
  Reflect.deleteProperty(window, "matchMedia");
  setSystemTime();
  useCompanySession.getState().clearSession();
  usePreferencesStore.setState({ clock: "24h", locale: "en" });
});

describe("My schedule", () => {
  /**
   * @given Someone working on site today.
   * @when My schedule opens.
   * @then Today is on top with its hours, place, Branch and time left, above the week from today.
   */
  it("opens on today with the week from it", async () => {
    const view = show();
    await screen.findByRole("group", { name: "The week" });
    expect(chosen().textContent).toContain("Today, Tuesday 27 April");
    expect(chosen().textContent).toContain("09:00 to 17:00");
    expect(chosen().textContent).toContain("On site, Cairo");
    expect(chosen().textContent).toContain("5 h 40 min left");
    expect(within(calendar()).getAllByRole("button")).toHaveLength(7);
    expect(view.asked()).toContainEqual({ from: "2027-04-27", to: "2027-05-03" });
    // Coming up never asks for more than 35 days.
    expect(view.asked()).toContainEqual({ from: "2027-04-26", to: "2027-05-30" });
  });

  /**
   * @given A week holding every kind of day.
   * @when My schedule opens.
   * @then Each day says in words what it is, without leaning on colour.
   */
  it("says every kind of day in words", async () => {
    show();
    await screen.findByRole("group", { name: "The week" });
    const said = (date: RegExp) => dayButton(date).getAttribute("aria-label");
    expect(said(/28 April/)).toBe(
      "Wednesday 28 April, 10:00 to 18:00, Remote, Changed for this day",
    );
    expect(said(/29 April/)).toBe(
      "Thursday 29 April, 09:00 to 17:00, On site, Cairo, Holiday: Labour Day",
    );
    expect(said(/30 April/)).toBe("Friday 30 April, Day off");
    expect(said(/1 May/)).toBe("Saturday 1 May, No schedule. Contact HR.");
    expect(said(/2 May/)).toBe("Sunday 2 May, Not employed on this day");
    expect(said(/3 May/)).toBe(
      "Monday 3 May, 22:00 to 06:00, On site, Cairo, Corrected, " +
        "Time moved by the clock change, Ends the next day",
    );
  });

  /**
   * @given A reader who chose the 12-hour clock.
   * @when My schedule opens.
   * @then Hours are written with AM and PM.
   */
  it("follows the 12-hour clock", async () => {
    usePreferencesStore.setState({ clock: "12h" });
    show();
    await screen.findByRole("group", { name: "The week" });
    expect(chosen().textContent).toContain("9:00 AM to 5:00 PM");
  });

  /**
   * @given The week on screen.
   * @when A day is chosen, then the next week is asked for, then today.
   * @then The chosen day moves to the top and the address carries the week and the day.
   */
  it("moves between days and weeks through the address", async () => {
    const view = show();
    await screen.findByRole("group", { name: "The week" });
    fireEvent.click(dayButton(/30 April/));
    expect(view.addresses.at(-1)).toEqual({ from: "2027-04-27", day: "2027-04-30" });
    expect(chosen().textContent).toContain("Day off");
    expect(dayButton(/30 April/).getAttribute("aria-pressed")).toBe("true");

    fireEvent.click(screen.getByRole("button", { name: "Next week" }));
    expect(view.addresses.at(-1)).toEqual({ from: "2027-05-04" });
    await waitFor(() =>
      expect(view.asked()).toContainEqual({ from: "2027-05-04", to: "2027-05-10" }),
    );

    fireEvent.click(screen.getByRole("button", { name: "Today" }));
    expect(view.addresses.at(-1)).toEqual({});
  });

  /**
   * @given The week on a touch screen.
   * @when It is swiped, in English and then in Arabic.
   * @then The week moves the way the reading direction runs.
   */
  it("swipes to the next week, mirrored in Arabic", async () => {
    const view = show();
    await screen.findByRole("group", { name: "The week" });
    const grid = calendar();
    const swipe = (from: number, to: number) => {
      fireEvent.touchStart(grid, { touches: [{ clientX: from }] });
      fireEvent.touchEnd(grid, { changedTouches: [{ clientX: to }] });
    };
    swipe(200, 100);
    expect(view.addresses.at(-1)).toEqual({ from: "2027-05-04" });
    await act(async () => {
      usePreferencesStore.setState({ locale: "ar" });
    });
    swipe(200, 100);
    expect(view.addresses.at(-1)).toEqual({ from: "2027-04-27" });
  });

  /**
   * @given A link to a day further ahead.
   * @when My schedule opens.
   * @then The week starts at that day and it is on top.
   */
  it("opens the day a link names", async () => {
    show({ day: "2027-05-20" });
    await screen.findByRole("group", { name: "The week" });
    expect(chosen().textContent).toContain("Thursday 20 May");
    expect(dayButton(/20 May/).getAttribute("aria-pressed")).toBe("true");
  });

  /**
   * @given A notice about a year of Holidays.
   * @when My schedule opens for that year.
   * @then It opens on the first Holiday within reach, else on today.
   */
  it("opens on the first Holiday of a year when it can know it", async () => {
    show({ holidaysOf: 2027 });
    await waitFor(() => expect(chosen().textContent).toContain("Thursday 29 April"));
    cleanup();
    show({ holidaysOf: 2029 }, () => ({}));
    await waitFor(() => expect(chosen().textContent).toContain("Today, Tuesday 27 April"));
  });

  /**
   * @given A changed day, a day off and a Holiday ahead.
   * @when My schedule opens and one of them is picked.
   * @then Each is listed with how far it is, and picking it opens that day.
   */
  it("lists what is coming up and jumps to it", async () => {
    const view = show();
    const coming = await screen.findByRole("region", { name: "Coming up" });
    await waitFor(() => expect(within(coming).getAllByRole("button")).toHaveLength(3));
    const [changed, off, next] = within(coming).getAllByRole("button");
    expect(changed?.textContent).toContain("Next changed day");
    expect(changed?.textContent).toContain("tomorrow");
    expect(off?.textContent).toContain("in 3 days");
    expect(next?.textContent).toContain("Labour Day, Thursday 29 April");
    if (!off) throw new Error("No day off is listed.");
    fireEvent.click(off);
    expect(view.addresses.at(-1)).toEqual({ day: "2027-04-30" });
  });

  /**
   * @given A schedule that cannot be read.
   * @when The reader tries again.
   * @then The week appears.
   */
  it("offers another try when the schedule cannot be read", async () => {
    const view = show({}, week, true);
    const retry = await screen.findByRole("button", { name: "Try again" });
    view.answers.failing = false;
    fireEvent.click(retry);
    await screen.findByRole("group", { name: "The week" });
  });

  /**
   * @given My schedule on screen.
   * @when A new notice arrives, and later midnight passes.
   * @then The schedule is read again, and then from the new day.
   */
  it("reads again on a new notice and at midnight", async () => {
    const timers = vi.spyOn(globalThis, "setInterval");
    const view = show();
    await screen.findByRole("group", { name: "The week" });
    const before = view.asked().length;
    view.answers.unread = 1;
    await act(async () => {
      await view.client.invalidateQueries({
        predicate: (query) => JSON.stringify(query.queryKey).includes("count"),
      });
    });
    await waitFor(() => expect(view.asked().length).toBeGreaterThan(before));

    setSystemTime(new Date("2027-04-28T00:01:00Z"));
    await act(async () => {
      for (const [tick, every] of timers.mock.calls)
        if (every === 60_000 && typeof tick === "function") tick();
    });
    await waitFor(() =>
      expect(view.asked()).toContainEqual({ from: "2027-04-28", to: "2027-05-04" }),
    );
    expect(chosen().textContent).toContain("Today, Wednesday 28 April");
  });

  /**
   * @given A night that began yesterday and is still running.
   * @when My schedule opens at two in the morning.
   * @then That night is on top with its time left, said to have begun yesterday.
   */
  it("keeps last night on top while it runs", async () => {
    setSystemTime(new Date("2027-04-27T02:00:00Z"));
    show({}, (date) => {
      if (date === "2027-04-26") return { periods: [period(date, "22:00", "06:00")] };
      return date === "2027-04-27" ? { kind: "day-off" } : {};
    });
    await waitFor(() => expect(chosen().textContent).toContain("Began yesterday, Monday 26 April"));
    expect(chosen().textContent).toContain("22:00 to 06:00");
    expect(chosen().textContent).toContain("4 h left");
  });

  /**
   * @given My schedule on today.
   * @when Its top is looked over.
   * @then Only the line naming the day is announced, never the time left.
   */
  it("announces a change of day and not the minutes", async () => {
    show();
    await screen.findByRole("group", { name: "The week" });
    const live = chosen().querySelectorAll("[aria-live]");
    expect(chosen().hasAttribute("aria-live")).toBe(false);
    expect([...live].map((each) => each.textContent)).toEqual(["Today, Tuesday 27 April"]);
  });

  /**
   * @given A week where one day is worked at another Branch.
   * @when My schedule opens.
   * @then Only that block names its Branch, in the short words.
   */
  it("names the Branch in a block only when it is not the usual one", async () => {
    const giza = {
      publicId: "6a0c5a0e-1b1d-4c55-9a53-0d6f4a7b9c33",
      name: "Giza",
      nameLanguage: "en" as const,
      secondName: null,
      deleted: false,
    };
    show({}, (date) => (date === "2027-04-28" ? { branch: giza, changed: true } : {}));
    await screen.findByRole("group", { name: "The week" });
    expect(dayButton(/27 April/).textContent).toContain("On site");
    expect(dayButton(/27 April/).textContent).not.toContain("Cairo");
    expect(dayButton(/28 April/).textContent).toContain("On site, Giza");
    expect(dayButton(/28 April/).textContent).toContain("Changed");
  });

  /**
   * @given A screen of either width.
   * @when My schedule opens.
   * @then Coming up is reached by keyboard where it is seen.
   */
  it.each([
    ["wide", true],
    ["narrow", false],
  ])("puts Coming up where a %s screen shows it", async (_, wide) => {
    Object.defineProperty(window, "matchMedia", {
      configurable: true,
      value: () => ({ matches: wide, addEventListener: () => {}, removeEventListener: () => {} }),
    });
    show();
    const coming = await screen.findByRole("region", { name: "Coming up" });
    const follows = coming.compareDocumentPosition(calendar()) & Node.DOCUMENT_POSITION_FOLLOWING;
    expect(follows !== 0).toBe(wide);
  });

  /**
   * @given A split day with a short gap.
   * @when It is on top.
   * @then The two times around the gap are written on separate lines.
   */
  it("keeps the times of a split day apart", async () => {
    show({}, (date) => ({
      periods: [period(date, "09:00", "12:00"), period(date, "13:00", "17:00")],
    }));
    await screen.findByRole("group", { name: "The week" });
    const row = (time: string) =>
      within(chosen()).getByText(time, { selector: "[data-row]" }).getAttribute("data-row");
    expect([row("09:00"), row("12:00"), row("13:00"), row("17:00")]).toEqual(["0", "0", "1", "0"]);
  });

  /**
   * @given Last night still running.
   * @when Today is chosen in the calendar, and then Today is pressed.
   * @then No day is marked while the night is on top, and Today brings the night back.
   */
  it("returns to the running night with Today", async () => {
    setSystemTime(new Date("2027-04-27T02:00:00Z"));
    const view = show({}, (date) =>
      date === "2027-04-26" ? { periods: [period(date, "22:00", "06:00")] } : {},
    );
    await waitFor(() => expect(chosen().textContent).toContain("Began yesterday"));
    expect(within(calendar()).queryByRole("button", { pressed: true })).toBeNull();
    fireEvent.click(dayButton(/27 April/));
    expect(chosen().textContent).toContain("Today, Tuesday 27 April");
    fireEvent.click(screen.getByRole("button", { name: "Today" }));
    expect(view.addresses.at(-1)).toEqual({});
    expect(chosen().textContent).toContain("Began yesterday");
  });

  /**
   * @given A day at another Branch, whose name is too wide for its block on the calendar.
   * @when My schedule opens.
   * @then The list in words shows on a computer too and names that Branch.
   */
  it("words a block with no room below the calendar on a computer", async () => {
    const giza = {
      publicId: "6a0c5a0e-1b1d-4c55-9a53-0d6f4a7b9c33",
      name: "Giza",
      nameLanguage: "en" as const,
      secondName: null,
      deleted: false,
    };
    laidOut({ narrow: true });
    show({}, (date) => (date === "2027-04-28" ? { branch: giza } : {}));
    const list = await screen.findByRole("list", { name: "Special days this week" });
    expect(list.getAttribute("class") ?? "").not.toContain("md:hidden");
    expect(list.textContent).toContain("On site, Giza");
  });

  /**
   * @given A reader on the 12-hour clock.
   * @when My schedule opens.
   * @then Each time stays whole, and only the gap between the two may break.
   */
  it("breaks the large hours only between the two times", async () => {
    usePreferencesStore.setState({ clock: "12h" });
    show();
    await screen.findByRole("group", { name: "The week" });
    const whole = [...chosen().querySelectorAll("[data-time]")].map((each) => each.textContent);
    expect(whole).toEqual(["9:00 AM to", "5:00 PM"]);
  });

  /**
   * @given A split day whose two blocks stand apart, or run into each other once drawn.
   * @when My schedule opens.
   * @then The first keeps a block per period, and the second one block with its periods ruled apart.
   */
  it("joins a split day's blocks only when they do not stand apart", async () => {
    const change: Change = (date) =>
      date === "2027-04-30"
        ? { periods: [period(date, "09:00", "12:00"), period(date, "13:00", "17:00")] }
        : {};
    const blocks = async () => {
      await screen.findByRole("group", { name: "The week" });
      return dayButton(/30 April/).querySelectorAll("[data-block]").length;
    };
    laidOut({});
    show({}, change);
    expect(await blocks()).toBe(2);
    cleanup();
    laidOut({ touching: true });
    show({}, change);
    expect(await blocks()).toBe(1);
    const periods = dayButton(/30 April/).querySelectorAll("[data-period]");
    expect(periods[1]?.getAttribute("class")).toContain("border-t");
  });

  /**
   * @given A browser with a smallest font size, so that no time is ever computed below 14 pixels.
   * @when My schedule opens with a time too wide for its column.
   * @then The steps down end at the smallest size and the page stays.
   */
  it("stops making times smaller when the browser draws them no smaller", async () => {
    laidOut({ overTimes: true });
    const computed = globalThis.getComputedStyle.bind(globalThis);
    vi.spyOn(globalThis, "getComputedStyle").mockImplementation((element, pseudo) => {
      const style = computed(element, pseudo);
      if (element.hasAttribute("data-time"))
        Object.defineProperty(style, "fontSize", { configurable: true, value: "14px" });
      return style;
    });
    show();
    const week = await screen.findByRole("group", { name: "The week" });
    await waitFor(() => expect(week.parentElement?.style.getPropertyValue("--time")).toBe("9px"));
  });
});
