import { afterEach, beforeEach, describe, expect, it, setSystemTime } from "bun:test";

import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";

import { useCompanySession } from "@/shared/auth";
import { i18next } from "@/shared/i18n";

import { problemBody } from "../../../../test/operation-fakes";
import { operationNetwork } from "../../../../test/operation-request-mock";
import { scheduleDays, schedulePerson } from "../../../../test/schedule-fixtures";
import { queryOf, renderSchedule } from "../../../../test/schedule-harness";
import type { TeamScheduleSearch } from "../model/team-search";
import { TeamSchedulePage } from "./team-schedule-page";

const names = ["Omar Nabil", "Mona Adel"];

interface Answer {
  status?: number;
  people?: number;
  total?: number;
}

function show({ status = 200, people = 2, total }: Answer = {}, start: TeamScheduleSearch = {}) {
  const network = operationNetwork.install();
  network.on("GET /api/v1/company/me/team-schedule", (input) => {
    if (status !== 200) return { status, body: problemBody(status) };
    const { from, to, page = 1 } = queryOf(input);
    return {
      status: 200,
      body: {
        from,
        to,
        items: names
          .slice(0, page > Math.ceil((total ?? people) / 10) ? 0 : people)
          .map((name, index) => ({
            ...schedulePerson,
            publicId: `e482762${index}-311b-4fe2-a73d-387967af596f`,
            name,
            days: scheduleDays(from, to, (date) => {
              if (date >= "2027-05-01") return { kind: "day-off" };
              if (index === 1 && date === "2027-04-28") return { kind: "no-schedule" };
              return {};
            }),
          })),
        meta: {
          mode: "page",
          page,
          pageSize: 10,
          totalItems: total ?? people,
          totalPages: Math.ceil((total ?? people) / 10),
        },
      },
    };
  });
  network.on("GET /api/v1/company/notifications/unread-count", () => ({
    status: 200,
    body: { unreadCount: 0 },
  }));
  const view = renderSchedule<TeamScheduleSearch>(start, (now, onSearch) => (
    <TeamSchedulePage search={now} onSearch={onSearch} />
  ));
  return { ...view, network };
}

beforeEach(async () => {
  setSystemTime(new Date("2027-04-27T11:20:00Z"));
  await i18next.changeLanguage("en");
});

afterEach(() => {
  cleanup();
  setSystemTime();
  useCompanySession.getState().clearSession();
});

describe("My team's schedule", () => {
  /**
   * @given Two people who report to the reader, with equal days in a row.
   * @when My team opens.
   * @then Each person is a row, equal neighbouring days are one band, and each band is in words.
   */
  it("joins equal days into bands, one row a person", async () => {
    show();
    const table = await screen.findByRole("table");
    const rows = within(table).getAllByRole("row").slice(1);
    expect(rows.map((each) => within(each).getByRole("rowheader").textContent)).toEqual([
      "ONOmar NabilFinance",
      "MAMona AdelFinance",
    ]);
    const cells = (index: number) =>
      within(rows[index] ?? table)
        .getAllByRole("cell")
        .map((cell) => [cell.getAttribute("colspan"), cell.textContent]);
    expect(cells(0)).toEqual([
      ["4", "Tuesday 27 April to Friday 30 April09:00 to 17:00On site"],
      ["3", "Saturday 1 May to Monday 3 MayDay off"],
    ]);
    expect(cells(1).map(([span]) => span)).toEqual(["1", "1", "2", "3"]);
    expect(cells(1)[1]?.[1]).toBe("Wednesday 28 AprilNo schedule");
  });

  /**
   * @given A phone.
   * @when Another day is picked in the strip.
   * @then The list shows each person's day and the address keeps the day.
   */
  it("lists everyone for the day picked on a phone", async () => {
    const view = show();
    const strip = await screen.findByRole("group", { name: "Day" });
    const list = screen.getByRole("list", { name: "My team's schedule" });
    expect(within(list).getAllByRole("listitem")).toHaveLength(2);
    fireEvent.click(within(strip).getByRole("button", { name: /28 April/ }));
    expect(view.addresses.at(-1)).toEqual({ day: "2027-04-28" });
    expect(within(list).getAllByRole("listitem")[1]?.textContent).toContain("No schedule");
  });

  /**
   * @given A Manager with more people than a page holds.
   * @when The next page and then the next week are asked for.
   * @then The address carries each.
   */
  it("moves by weeks and pages through many people", async () => {
    const view = show({ total: 30 });
    await screen.findByRole("table");
    fireEvent.click(screen.getByRole("button", { name: "Next page" }));
    expect(view.addresses.at(-1)).toEqual({ page: 2 });
    fireEvent.click(screen.getByRole("button", { name: "Next week" }));
    expect(view.addresses.at(-1)).toEqual({ from: "2027-05-04", page: 2 });
  });

  /**
   * @given Nothing to show.
   * @when My team opens.
   * @then It says nobody reports to the reader, with no error.
   */
  it.each([
    ["nobody reports to the reader", { people: 0 }],
    ["the Company refuses the read", { status: 403 }],
  ])("is quietly empty when %s", async (_, answer) => {
    show(answer);
    await screen.findByText("Nobody reports to you");
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
  });

  /**
   * @given A team week that cannot be read.
   * @when My team opens.
   * @then Another try is offered.
   */
  it("offers another try when the schedule cannot be read", async () => {
    const view = show({ status: 500 });
    await waitFor(() => screen.getByRole("button", { name: "Try again" }));
    expect(view.network.count("GET /api/v1/company/me/team-schedule")).toBe(1);
  });

  /**
   * @given An address naming a page past the last one.
   * @when My team opens.
   * @then The last page is shown instead of an empty table.
   */
  it("goes to the last page when the address is past it", async () => {
    show({}, { page: 2 });
    const table = await screen.findByRole("table");
    await waitFor(() => expect(within(table).getAllByRole("rowheader")).toHaveLength(2));
  });

  /**
   * @given The second page of a large team.
   * @when The next week is asked for.
   * @then The page is kept.
   */
  it("keeps the page when the week changes", async () => {
    const view = show({ total: 30 }, { page: 2 });
    await screen.findByRole("table");
    fireEvent.click(screen.getByRole("button", { name: "Next week" }));
    expect(view.addresses.at(-1)).toEqual({ from: "2027-05-04", page: 2 });
  });

  /**
   * @given A notice that names a day.
   * @when My team opens on it.
   * @then That column is marked in the table.
   */
  it("marks the day a notice names", async () => {
    show({}, { day: "2027-04-29" });
    const table = await screen.findByRole("table");
    const marked = within(table)
      .getAllByRole("columnheader")
      .filter((header) => header.textContent?.includes("Chosen day"));
    expect(marked.map((header) => header.textContent)).toEqual(["Chosen dayThu29"]);
  });
});
