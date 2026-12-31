import { afterEach, beforeEach, describe, expect, it, setSystemTime } from "bun:test";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";

import { useCompanySession } from "@/shared/auth";
import { usePreferencesStore } from "@/shared/config";
import { i18next } from "@/shared/i18n";

import { companySessionFixture } from "../../../../test/audience-fixtures";
import { accessPolicyBody } from "../../../../test/company-organization-fixtures";
import { problemBody } from "../../../../test/operation-fakes";
import { operationNetwork } from "../../../../test/operation-request-mock";
import type { Holiday } from "../api/holidays";
import { HolidaysPage } from "./holidays-page";

// The router restores scroll on navigation, which jsdom cannot do.
window.scrollTo = () => {};

const holiday = (publicId: string, name: string, startsOn: string, endsOn = startsOn): Holiday => ({
  publicId: `${publicId}0d67fb0-9562-4d94-a6d4-dce8e3ac17b6`,
  name,
  nameLanguage: "en",
  secondName: null,
  startsOn,
  endsOn,
  wholeCompany: true,
  branches: [],
  cancelled: false,
  canChange: true,
  canCancel: true,
});
const fitr = holiday("a", "Eid al-Fitr", "2027-03-09", "2027-03-12");
const labour = holiday("b", "Labour Day", "2027-05-01");

const all = [
  "company-access-policies:read",
  "company-holidays:read",
  "company-holidays:create",
  "company-holidays:update",
];

async function renderCopy({ items = [fitr, labour], year = 2028, permissions = all } = {}) {
  operationNetwork.install();
  const network = operationNetwork.current;
  network.on("GET /api/v1/company/holidays", (input) => {
    const from = /"from":"(\d{4})/.exec(JSON.stringify(input))?.[1] ?? "";
    return {
      status: 200,
      // As the server does, those that touch the year.
      body: {
        items: items.filter(
          (item) => item.startsOn <= `${from}-12-31` && item.endsOn >= `${from}-01-01`,
        ),
      },
    };
  });
  network.on("GET /api/v1/company/access-policy", () => ({
    status: 200,
    body: accessPolicyBody("NORMAL"),
  }));
  network.on("POST /api/v1/company/holidays/bulk/preview", () => ({
    status: 200,
    body: { added: 2, alreadyThere: 0, notified: 248 },
  }));
  useCompanySession.getState().setSession(companySessionFixture({ permissions }));

  const root = createRootRoute();
  const router = createRouter({
    routeTree: root.addChildren([
      createRoute({
        getParentRoute: () => root,
        path: "/company/holidays",
        component: () => <HolidaysPage year={year} onYearChange={() => {}} />,
      }),
    ]),
    history: createMemoryHistory({ initialEntries: ["/company/holidays"] }),
  });
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  await screen.findByRole("heading", { name: "May" });
  return network;
}

const day = (date: string) => document.querySelector<HTMLElement>(`[data-date="${date}"]`)!;
const press = async (name: string | RegExp) =>
  act(async () => {
    fireEvent.click(screen.getByRole("button", { name }));
  });
const start = async (from = 2027) =>
  act(async () => {
    fireEvent.click(await screen.findByRole("button", { name: `Copy from ${from}` }));
  });
const entry = (name: string) => within(screen.getByRole("listitem", { name }));
const bodies = (network: typeof operationNetwork.current, key: string) =>
  network.calls.filter((call) => call.key === key).map((call) => call.input);

beforeEach(async () => {
  setSystemTime(new Date("2027-04-20T09:00:00Z"));
  usePreferencesStore.setState({ locale: "en" });
  await i18next.changeLanguage("en");
});
afterEach(() => {
  cleanup();
  setSystemTime();
});

describe("Copying last year's Holidays", () => {
  /**
   * @given An empty year after one with Holidays.
   * @when Copying is chosen and the draft is added.
   * @then It is offered once, the number told is shown and the whole draft is sent in one step.
   */
  it("offers copying once in an empty year and adds the draft", async () => {
    const network = await renderCopy();
    network.on("POST /api/v1/company/holidays/bulk", () => ({
      status: 200,
      body: { added: 2, alreadyThere: 0, items: [] },
    }));
    await screen.findByText(/No holidays in 2028 yet/);
    expect(screen.getAllByRole("button", { name: "Copy from 2027" })).toHaveLength(1);

    await start();
    expect(day("2028-03-09").dataset.band).toBe("all");
    await screen.findByText("248 people");
    await press("Add 2 holidays");
    await screen.findByText("Holidays added");

    const body = {
      year: 2028,
      holidays: [
        {
          name: "Eid al-Fitr",
          secondName: null,
          startsOn: "2028-03-09",
          endsOn: "2028-03-12",
          wholeCompany: true,
        },
        {
          name: "Labour Day",
          secondName: null,
          startsOn: "2028-05-01",
          endsOn: "2028-05-01",
          wholeCompany: true,
        },
      ],
    };
    expect(bodies(network, "POST /api/v1/company/holidays/bulk")).toEqual([{ body }]);
  });

  /**
   * @given A year that already holds one of last year's Holidays on other days.
   * @when Copying is started from the header.
   * @then That one is marked as added and cannot be ticked.
   */
  it("marks what is already there", async () => {
    await renderCopy({ items: [fitr, labour, holiday("c", "Eid al-Fitr", "2028-02-26")] });

    await start();

    expect(entry("Eid al-Fitr").getByText("Already added")).toBeTruthy();
    expect(entry("Eid al-Fitr").getByRole<HTMLInputElement>("checkbox").disabled).toBe(true);
    expect(screen.getByRole("button", { name: "Add 1 holiday" })).toBeTruthy();
  });

  /**
   * @given A draft of this year, where one date has passed.
   * @when It is opened.
   * @then The passed one waits to be moved and is not added.
   */
  it("waits for a passed date to be moved", async () => {
    await renderCopy({
      year: 2027,
      items: [holiday("d", "Winter", "2026-01-07"), holiday("e", "Autumn", "2026-10-06")],
    });

    await start(2026);

    expect(entry("Winter").getByText(/Already past/)).toBeTruthy();
    expect(entry("Winter").getByRole<HTMLInputElement>("checkbox").disabled).toBe(true);
    expect(screen.getByRole("button", { name: "Add 1 holiday" })).toBeTruthy();
  });

  /**
   * @given A draft entry that is opened.
   * @when The Islamic date is used, and then the same date again.
   * @then It takes the estimated date with its length, and goes back.
   */
  it("uses the Islamic date as an estimate and goes back", async () => {
    await renderCopy();
    await start();
    await press("Eid al-Fitr");

    await press("Use the Islamic date");
    expect(entry("Eid al-Fitr").getByText("Sat 26 Feb – Tue 29 Feb")).toBeTruthy();
    expect(entry("Eid al-Fitr").getByText(/estimated/)).toBeTruthy();
    await press("Use the same date");

    expect(entry("Eid al-Fitr").getByText("Thu 9 Mar – Sun 12 Mar")).toBeTruthy();
    expect(entry("Eid al-Fitr").queryByText(/estimated/)).toBeNull();
  });

  /**
   * @given A draft.
   * @when A band is dragged and given up with Escape, then stepped by a day and unticked.
   * @then The drag leaves it, the step moves it, and unticked it is no longer drawn.
   */
  it("moves drafts on the calendar and in the list", async () => {
    await renderCopy();
    await start();

    fireEvent(day("2028-05-01"), new MouseEvent("pointerdown", { bubbles: true, button: 0 }));
    document.elementFromPoint = () => day("2028-05-08");
    fireEvent.pointerMove(document);
    expect(day("2028-05-08").dataset.band).toBe("all");
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(day("2028-05-08").dataset.band).toBeUndefined();

    await press("One day later: Labour Day");
    expect(day("2028-05-02").dataset.band).toBe("all");
    fireEvent.click(entry("Labour Day").getByRole("checkbox"));
    expect(day("2028-05-02").dataset.band).toBeUndefined();
    expect(screen.getByRole("button", { name: "Add 1 holiday" })).toBeTruthy();
  });

  /**
   * @given A server that refuses the second entry.
   * @when The draft is added.
   * @then The refusal is shown on that entry and nothing is said to be added.
   */
  it("shows a refusal on the entry at fault", async () => {
    const network = await renderCopy();
    network.on("POST /api/v1/company/holidays/bulk", () => ({
      status: 422,
      body: problemBody(422, {
        invalidParams: ["/holidays/1/startsOn"],
        entries: [{ index: 1, code: "HOLIDAY_STARTS_IN_PAST", detail: "no" }],
      }),
    }));
    await start();

    await press("Add 2 holidays");

    await screen.findByText(/Nothing was added/);
    expect(entry("Labour Day").getByText("The first day cannot be before today.")).toBeTruthy();
    expect(entry("Eid al-Fitr").queryByRole("alert")).toBeNull();
    expect(screen.queryByText("Holidays added")).toBeNull();
  });

  /**
   * @given A draft that has been changed.
   * @when Cancel is pressed and the question declined.
   * @then The draft is kept.
   */
  it("guards a changed draft", async () => {
    await renderCopy();
    await start();
    await press("One day later: Labour Day");

    await press("Cancel");
    expect(screen.getByRole("dialog", { name: "Discard your changes?" })).toBeTruthy();
    await press("Keep editing");

    expect(day("2028-05-02").dataset.band).toBe("all");
  });

  /**
   * @given More than a hundred Holidays last year.
   * @when The draft is opened.
   * @then It says so and cannot be added until some are unticked.
   */
  it("adds at most a hundred", async () => {
    const many = Array.from({ length: 101 }, (_, index) =>
      holiday(String(index).padStart(7, "1").slice(-1), `Day ${index}`, "2027-05-01"),
    ).map((item, index) => ({
      ...item,
      publicId: `${String(index).padStart(8, "0")}-9562-4d94-a6d4-dce8e3ac17b6`,
    }));
    await renderCopy({ items: many });

    await start();

    expect(screen.getByText(/At most 100/)).toBeTruthy();
    expect(screen.getByRole<HTMLButtonElement>("button", { name: /Add 101/ }).disabled).toBe(true);
    fireEvent.click(entry("Day 0").getByRole("checkbox"));
    expect(screen.getByRole<HTMLButtonElement>("button", { name: /Add 100/ }).disabled).toBe(false);
  }, 30_000);

  /**
   * @given Someone who may not add Holidays.
   * @when They open an empty year.
   * @then No copying is offered.
   */
  it("offers nothing without the permission to add", async () => {
    await renderCopy({ permissions: ["company-access-policies:read", "company-holidays:read"] });

    expect(screen.queryByRole("button", { name: /Copy from/ })).toBeNull();
  });

  /**
   * @given A draft entry whose date has passed.
   * @when It is pressed and the mouse stirs within the day.
   * @then It stays where it was and there is nothing to guard.
   */
  it("does not move a draft by a press within its day", async () => {
    await renderCopy({ year: 2027, items: [holiday("d", "Winter", "2026-01-07")] });
    await start(2026);

    fireEvent(day("2027-01-07"), new MouseEvent("pointerdown", { bubbles: true, button: 0 }));
    document.elementFromPoint = () => day("2027-01-07");
    fireEvent.pointerMove(document);
    fireEvent.pointerUp(document);

    expect(day("2027-01-07").dataset.draft).toBe("true");
    await press("Cancel");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  /**
   * @given A Holiday that runs from one year into the next.
   * @when It is copied.
   * @then The one stored does not count as the new year's own.
   */
  it("does not take a Holiday crossing the new year for an added one", async () => {
    await renderCopy({ items: [holiday("f", "New Year", "2027-12-30", "2028-01-02")] });

    await start();

    expect(entry("New Year").queryByText("Already added")).toBeNull();
    expect(screen.getByRole("button", { name: "Add 1 holiday" })).toBeTruthy();
  });

  /**
   * @given A draft on the first days of the year.
   * @when It is dragged back by its last day, and its first day is picked.
   * @then It cannot start in the year before.
   */
  it("keeps a draft's first day in the year", async () => {
    await renderCopy({ items: [holiday("3", "Opening", "2027-01-01", "2027-01-03")] });
    await start();

    fireEvent(day("2028-01-03"), new MouseEvent("pointerdown", { bubbles: true, button: 0 }));
    document.elementFromPoint = () => day("2028-01-01");
    fireEvent.pointerMove(document);
    fireEvent.pointerUp(document);
    expect(day("2028-01-01").dataset.draft).toBe("true");

    // The press on its band has opened the row.
    await act(async () => {
      fireEvent.click(document.querySelector('[id^="copy-startsOn-"]')!);
    });
    await press("Previous month");

    const grid = within(screen.getByRole("grid"));
    expect(grid.getByText("31").closest("button")!.disabled).toBe(true);
  });

  /**
   * @given A server that refuses an entry as outside the year.
   * @when The draft is previewed.
   * @then The entry says so.
   */
  it("says when an entry is outside the year", async () => {
    const network = await renderCopy();
    network.on("POST /api/v1/company/holidays/bulk/preview", () => ({
      status: 422,
      body: problemBody(422, {
        invalidParams: ["/holidays/1/startsOn"],
        entries: [{ index: 1, code: "HOLIDAY_OUTSIDE_YEAR", detail: "no" }],
      }),
    }));
    await start();

    expect(
      await entry("Labour Day").findByText("The first day is outside the year being filled."),
    ).toBeTruthy();
  });

  /**
   * @given A draft band.
   * @when It is pressed and then let go.
   * @then Its row is scrolled to only on the release.
   */
  it("scrolls to a pressed draft's row only once it is let go", async () => {
    await renderCopy();
    await start();
    const scrolled: string[] = [];
    Element.prototype.scrollIntoView = function () {
      scrolled.push(this.id);
    };

    fireEvent(day("2028-05-01"), new MouseEvent("pointerdown", { bubbles: true, button: 0 }));
    expect(scrolled).toEqual([]);
    fireEvent.pointerUp(document);

    expect(scrolled).toEqual([`copy-entry-${labour.publicId}`]);
    Reflect.deleteProperty(Element.prototype, "scrollIntoView");
  });

  /**
   * @given A draft, and a Holiday someone else adds to the new year meanwhile.
   * @when The draft is added.
   * @then Nothing is sent and the newcomer is shown, and adding again goes through.
   */
  it("stops to show what someone else has added", async () => {
    const items = [fitr, labour];
    const network = await renderCopy({ items });
    network.on("POST /api/v1/company/holidays/bulk", () => ({
      status: 200,
      body: { added: 1, alreadyThere: 0, items: [] },
    }));
    await start();
    items.push(holiday("4", "Labour Day", "2028-05-01"));

    await press("Add 2 holidays");

    await screen.findByText(/added holidays to 2028 since you started/);
    expect(entry("Labour Day").getByText("Already added")).toBeTruthy();
    expect(bodies(network, "POST /api/v1/company/holidays/bulk")).toHaveLength(0);
    await press("Add 1 holiday");
    await screen.findByText("Holidays added");
  });

  /**
   * @given A server that finds every entry already there.
   * @when The draft is added.
   * @then The page does not say that any were added.
   */
  it("does not claim to add what was already there", async () => {
    const network = await renderCopy();
    network.on("POST /api/v1/company/holidays/bulk", () => ({
      status: 200,
      body: { added: 0, alreadyThere: 2, items: [] },
    }));
    await start();

    await press("Add 2 holidays");

    await screen.findByText("Nothing was added: they are already there.");
    expect(screen.queryByText("Holidays added")).toBeNull();
  });

  /**
   * @given Holidays of Branches, some or all of them deleted since.
   * @when They are drafted and the one left with none is given to the whole Company.
   * @then The deleted ones are named and the Holiday can be added.
   */
  it("names deleted Branches and lets another coverage be chosen", async () => {
    const place = (publicId: string, name: string, deleted: boolean) => ({
      publicId: `${publicId}0d67fb0-9562-4d94-a6d4-dce8e3ac17b6`,
      name,
      nameLanguage: "en" as const,
      secondName: null,
      deleted,
    });
    const giza = place("1", "Giza", true);
    await renderCopy({
      items: [
        {
          ...holiday("5", "Some", "2027-07-01"),
          wholeCompany: false,
          branches: [place("2", "Cairo", false), giza],
        },
        { ...holiday("6", "Gone", "2027-07-26"), wholeCompany: false, branches: [giza] },
      ],
    });
    await start();

    expect(entry("Some").getByText("Left out, deleted: Giza.")).toBeTruthy();
    await press("Gone");
    await press("Whole Company");

    expect(screen.getByRole("button", { name: "Add 2 holidays" })).toBeTruthy();
  });

  /**
   * @given A draft band reached by keyboard, and a draft then closed.
   * @when Enter is pressed on the band, and Cancel afterwards.
   * @then The focus goes to its row, and back to what started the copy.
   */
  it("moves the focus to the row and back", async () => {
    await renderCopy();
    await start();

    await act(async () => {
      fireEvent.click(day("2028-05-01"));
    });
    expect(document.activeElement?.textContent).toBe("Labour Day");
    await press("Cancel");

    expect(document.activeElement?.textContent).toBe("Copy from 2027");
  });

  /**
   * @given A Branch Holiday whose Branch is deleted while its draft is open.
   * @when Adding is refused.
   * @then The deleted Branch is named and another coverage can be chosen.
   */
  it("offers a choice when a Branch is refused later", async () => {
    const cairo = {
      publicId: "20d67fb0-9562-4d94-a6d4-dce8e3ac17b6",
      name: "Cairo",
      nameLanguage: "en" as const,
      secondName: null,
      deleted: false,
    };
    const at = "2026-09-20T09:00:00.000Z";
    const { deleted: _, ...branch } = cairo;
    const listed = [
      {
        ...branch,
        city: "Cairo",
        country: "EG",
        streetAddress: null,
        timeZone: null,
        createdAt: at,
        updatedAt: at,
      },
    ];
    const network = await renderCopy({
      items: [{ ...holiday("7", "Local", "2027-07-01"), wholeCompany: false, branches: [cairo] }],
      permissions: [...all, "company-branches:read"],
    });
    network.on("GET /api/v1/company/branches", () => ({ status: 200, body: { items: listed } }));
    network.on("POST /api/v1/company/holidays/bulk", () => ({
      status: 422,
      body: problemBody(422, {
        invalidParams: ["/holidays/0/branchPublicIds"],
        entries: [{ index: 0, detail: "no" }],
      }),
    }));
    await start();
    listed.length = 0;

    await press("Add 1 holiday");

    await entry("Local").findByText("Left out, deleted: Cairo.");
    await press("Local");
    await press("Whole Company");
    expect(screen.getByRole<HTMLButtonElement>("button", { name: "Add 1 holiday" }).disabled).toBe(
      false,
    );
  });

  /**
   * @given A Branch Holiday drafted by someone who may not view Branches.
   * @when Whole Company is chosen, then Branches again.
   * @then Its Branches are still the ticked ones.
   */
  it("keeps the Branches through Whole Company and back", async () => {
    await renderCopy({
      items: [{ ...holiday("8", "Local", "2027-07-01"), wholeCompany: false, branches: [cairo] }],
    });
    await start();
    await press("Local");

    await press("Whole Company");
    expect(entry("Local").queryByText("Cairo", { exact: false })).toBeNull();
    await press("Chosen Branches");

    expect(entry("Local").getByText("Cairo", { exact: false })).toBeTruthy();
    expect(screen.getByRole<HTMLButtonElement>("button", { name: "Add 1 holiday" }).disabled).toBe(
      false,
    );
  });

  /**
   * @given A draft of one Branch's Holiday.
   * @when Another Branch is chosen for it.
   * @then The day names both.
   */
  it("names a newly chosen Branch on the calendar", async () => {
    const at = "2026-09-20T09:00:00.000Z";
    const { deleted: _, ...first } = cairo;
    const second = { ...first, publicId: "30d67fb0-9562-4d94-a6d4-dce8e3ac17b6", name: "Alex" };
    const network = await renderCopy({
      items: [{ ...holiday("9", "Local", "2027-07-01"), wholeCompany: false, branches: [cairo] }],
      permissions: [...all, "company-branches:read"],
    });
    network.on("GET /api/v1/company/branches", () => ({
      status: 200,
      body: {
        items: [first, second].map((b) => ({
          ...b,
          city: "Cairo",
          country: "EG",
          streetAddress: null,
          timeZone: null,
          createdAt: at,
          updatedAt: at,
        })),
      },
    }));
    await start();
    await press("Local");

    await screen.findByRole("button", { name: "Alex" });
    await press("Alex");

    const label = day("2028-07-01").getAttribute("aria-label");
    expect(label).toContain("Cairo");
    expect(label).toContain("Alex");
  });
});

const cairo = {
  publicId: "20d67fb0-9562-4d94-a6d4-dce8e3ac17b6",
  name: "Cairo",
  nameLanguage: "en" as const,
  secondName: null,
  deleted: false,
};
