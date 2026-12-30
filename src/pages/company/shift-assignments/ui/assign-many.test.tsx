import { afterEach, beforeEach, describe, expect, it, setSystemTime } from "bun:test";

import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";

import { useCompanySession } from "@/shared/auth";
import { usePreferencesStore } from "@/shared/config";
import { i18next } from "@/shared/i18n";

import { clash } from "../../../../test/clash-fixtures";
import { problemBody } from "../../../../test/operation-fakes";
import {
  branchId,
  departmentId,
  peopleSchedulesBody,
  scheduledIds,
  type ScheduledPerson,
  scheduledPerson,
  shiftIds,
  unscheduledPerson,
} from "../../../../test/shift-assignment-fixtures";
import {
  all,
  chooseShift,
  later,
  PEOPLE,
  pickDate,
  press,
  renderPage,
  sent,
  turnChangesOff,
} from "./page-harness";

const PREVIEW_MANY = "POST /api/v1/company/shift-assignments/bulk/preview";
const ASSIGN_MANY = "POST /api/v1/company/shift-assignments/bulk";

const lailaId = "0c333333-3333-4333-8333-333333333333";
const laila = (patch: Partial<ScheduledPerson> = {}) =>
  scheduledPerson({ publicId: lailaId, name: "Laila Adel", employeeCode: "EMP-11", ...patch });
const three = () => [scheduledPerson(), unscheduledPerson(), laila()];

const listed = (publicId: string, name: string) => ({ publicId, name });
const omar = listed(scheduledIds.omar, "Omar Nabil");
const mona = listed(scheduledIds.mona, "Mona Hassan");
const adel = listed(lailaId, "Laila Adel");
const refused = (person: typeof omar, code: string) => ({
  ...person,
  code,
  message: "Server English that is never shown",
});

interface Outcome {
  assigned?: (typeof omar)[];
  unchanged?: (typeof omar)[];
  notAssigned?: ReturnType<typeof refused>[];
}

const outcome = ({ assigned = [], unchanged = [], notAssigned = [] }: Outcome) => ({
  assigned,
  unchanged,
  notAssigned,
});
const previewed = (patch: Outcome, employees = 0, managers = 0) => ({
  status: 200,
  body: { ...outcome(patch), notified: { employees, managers } },
});

function renderMany(setup: Parameters<typeof renderPage>[0] = {}) {
  const page = renderPage({ people: three(), ...setup });
  page.network.on(PREVIEW_MANY, () => previewed({ assigned: [omar, mona, adel] }, 3, 1));
  page.network.on(ASSIGN_MANY, () => ({
    status: 200,
    body: outcome({ assigned: [omar, mona, adel] }),
  }));
  return page;
}

/** Drawn once as cards and once as a table. */
async function box(name: string) {
  const [checkbox] = await screen.findAllByRole("checkbox", { name: `Choose ${name}` });
  return checkbox as HTMLInputElement;
}
const tick = async (...names: string[]) => {
  for (const name of names) fireEvent.click(await box(name));
};
const bar = () => screen.getByRole("region", { name: "Chosen people" });
const openMany = (count: number) => {
  press(`Assign Shift to the ${count} chosen`);
  return screen.getByRole("complementary");
};
const effect = () => screen.getByRole("region", { name: "What will happen" });
const reads = (text: string) => waitFor(() => expect(effect()).toHaveTextContent(text), later);
const save = () => screen.getByRole("button", { name: /^Assign Shift to \d+ (person|people)$/ });
const result = () => screen.findByRole("region", { name: "Result" }, later);

/** The names are drawn once the list of who is chosen is opened. */
async function openWho(panel: HTMLElement, count: number) {
  fireEvent.click(within(panel).getByText(`Who (${count} people)`));
  await within(panel).findAllByRole("button", { name: /^Leave out/ });
}

async function ready(names = ["Omar Nabil", "Mona Hassan", "Laila Adel"]) {
  await tick(...names);
  const panel = openMany(names.length);
  await chooseShift(panel, /Night/);
  await waitFor(() => expect(save()).toBeEnabled(), later);
  return panel;
}

beforeEach(() => setSystemTime(new Date("2026-12-29T09:00:00.000Z")));

afterEach(async () => {
  cleanup();
  setSystemTime();
  useCompanySession.getState().clearSession();
  usePreferencesStore.setState({ locale: "en", clock: "24h" });
  await i18next.changeLanguage("en");
});

describe("Assigning many while changes are refused", () => {
  /**
   * @given Someone who may not read the access policy, and two people ticked.
   * @when The preview is refused as read-only.
   * @then The reason is shown in place of a failed check.
   */
  it("says why the preview was refused", async () => {
    const { network } = renderMany({
      permissions: all.filter((item) => item !== "company-access-policies:read"),
    });
    network.on(PREVIEW_MANY, () => ({
      status: 403,
      body: problemBody(403, { code: "COMPANY_ACCESS_DENIED", mode: "READ_ONLY" }),
    }));
    await tick("Omar Nabil");
    await tick("Mona Hassan");
    const panel = openMany(2);
    await chooseShift(panel, /Night/);

    expect(
      await screen.findByText("Your company workspace is read-only", undefined, later),
    ).toBeInTheDocument();
    expect(screen.queryByText("Could not check this change. Try again.")).not.toBeInTheDocument();
  });
});

describe("Choosing many people", () => {
  /**
   * @given Someone ticked.
   * @when The list is searched and another filter is set.
   * @then The count stays in sight, and the choice can be cleared.
   */
  it("keeps the choice while the list changes", async () => {
    const { network, router } = renderMany();
    await tick("Omar Nabil");
    expect(bar()).toHaveTextContent("1 person chosen");

    network.on(PEOPLE, () => ({ status: 200, body: peopleSchedulesBody([unscheduledPerson()]) }));
    press("No schedule (1)");
    await waitFor(() => expect(router.state.location.search).toEqual({ only: "no-schedule" }));
    await tick("Mona Hassan");

    expect(bar()).toHaveTextContent("2 people chosen");
    press("Clear selection", bar());
    expect(screen.queryByRole("region", { name: "Chosen people" })).not.toBeInTheDocument();
    expect(await box("Mona Hassan")).not.toBeChecked();
  });

  /**
   * @given A page of three people.
   * @when The first is ticked and the last is ticked with Shift held.
   * @then Everyone between is chosen too.
   */
  it("chooses a range with Shift", async () => {
    renderMany();
    await tick("Omar Nabil");
    fireEvent.click(await box("Laila Adel"), { shiftKey: true });

    expect(bar()).toHaveTextContent("3 people chosen");
    expect(await box("Mona Hassan")).toBeChecked();
  });

  /**
   * @given A page of people.
   * @when The page's box is ticked, then cleared.
   * @then The whole page is chosen, then none of it.
   */
  it("chooses the whole page at once", async () => {
    renderMany();
    const [page] = await screen.findAllByRole("checkbox", {
      name: "Choose everyone on this page",
    });
    fireEvent.click(page as HTMLElement);
    expect(bar()).toHaveTextContent("3 people chosen");

    fireEvent.click(page as HTMLElement);
    expect(screen.queryByRole("region", { name: "Chosen people" })).not.toBeInTheDocument();
  });

  /**
   * @given A Branch filtered that holds more people than the page.
   * @when "Choose all" is used, and then someone is left out.
   * @then Those people are sent by id, never the Branch.
   */
  it("chooses everyone in a Branch and sends them by id", async () => {
    const { network } = renderMany({ search: `?branch=${branchId}` });
    network.on(PEOPLE, (input) => {
      const { pageSize } = (input as { query: { pageSize: number } }).query;
      return {
        status: 200,
        body:
          pageSize === 200
            ? peopleSchedulesBody(three(), { pageSize: 200 })
            : peopleSchedulesBody([scheduledPerson()], { totalItems: 3, totalPages: 1 }),
      };
    });
    fireEvent.click(await screen.findByRole("button", { name: "Choose all 3" }));
    await waitFor(() => expect(bar()).toHaveTextContent("3 people chosen"));
    const panel = openMany(3);
    await chooseShift(panel, /Night/);
    await waitFor(() =>
      expect(sent(network, PREVIEW_MANY)).toEqual({
        body: {
          shiftPublicId: shiftIds.night,
          startsOn: "2026-12-29",
          userPublicIds: [scheduledIds.omar, scheduledIds.mona, lailaId],
        },
      }),
    );

    await openWho(panel, 3);
    press("Leave out Laila Adel", panel);
    await waitFor(() =>
      expect(sent(network, PREVIEW_MANY)).toMatchObject({
        body: { userPublicIds: [scheduledIds.omar, scheduledIds.mona] },
      }),
    );
  });
  /**
   * @given A Branch with more than 1,000 people.
   * @when "Choose all" is used.
   * @then It says the limit, and nothing is read or sent for them.
   */
  it("says the limit before anything is sent", async () => {
    const { network } = renderMany({ search: `?branch=${branchId}` });
    network.on(PEOPLE, () => ({
      status: 200,
      body: peopleSchedulesBody(three(), { totalItems: 1001, totalPages: 41 }),
    }));
    fireEvent.click(await screen.findByRole("button", { name: "Choose all 1,001" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Up to 1,000 people can be assigned at a time.",
    );
    expect(screen.queryByRole("region", { name: "Chosen people" })).not.toBeInTheDocument();
  });
});

describe("Before saving for many", () => {
  /**
   * @given Two people whose own days differ.
   * @when A Shift is chosen for today.
   * @then The later day is sent, and it is shown.
   */
  it("starts on the latest today among them", async () => {
    const { network } = renderMany({
      people: [scheduledPerson(), laila({ today: "2026-12-30" })],
    });
    await tick("Omar Nabil", "Laila Adel");
    const panel = openMany(2);
    await chooseShift(panel, /Night/);

    await waitFor(() =>
      expect(sent(network, PREVIEW_MANY)).toMatchObject({ body: { startsOn: "2026-12-30" } }),
    );
    expect(panel).toHaveTextContent("Starts 30 Dec 2026.");
  });

  /**
   * @given People of whom one is assigned, one already is and one cannot be.
   * @when The preview is read.
   * @then Each is counted, the refusal is named in words, and those told are counted.
   */
  it("says who will be assigned, who already is and who cannot be", async () => {
    const { network } = renderMany();
    network.on(PREVIEW_MANY, () =>
      previewed(
        {
          assigned: [omar],
          unchanged: [mona],
          notAssigned: [refused(adel, "BEFORE_HIRE_DATE")],
        },
        1,
        2,
      ),
    );
    await ready();

    await reads("1 person will be assigned Night.");
    expect(effect()).toHaveTextContent("1 person already has it.");
    expect(effect()).toHaveTextContent("1 person cannot be assigned");
    expect(effect()).toHaveTextContent("Hired after the first day: Laila Adel (starts work");
    expect(effect()).toHaveTextContent("1 person and 2 managers will be notified in the portal.");
    expect(effect()).not.toHaveTextContent("BEFORE_HIRE_DATE");
    expect(effect()).not.toHaveTextContent("Server English");
  });

  /**
   * @given Someone the list shows on Office, chosen with another for Office.
   * @when The server answers that one of them already has it.
   * @then Both were sent, and the server's answer is what is shown.
   */
  it("leaves it to the server to say who already has the Shift", async () => {
    const { network } = renderMany({ people: [scheduledPerson(), unscheduledPerson()] });
    network.on(PREVIEW_MANY, () => previewed({ assigned: [mona], unchanged: [omar] }, 1, 0));
    await tick("Omar Nabil", "Mona Hassan");
    await chooseShift(openMany(2), /Office/);

    await reads("1 person will be assigned Office.");
    expect(effect()).toHaveTextContent("1 person already has it.");
    expect(sent(network, PREVIEW_MANY)).toMatchObject({
      body: { userPublicIds: [scheduledIds.omar, scheduledIds.mona] },
    });
  });
  /**
   * @given A temporary Rotation for many.
   * @when The preview is read.
   * @then It says Day 1 and what each returns to after the last day.
   */
  it("says Day 1 and what follows the last day", async () => {
    renderMany({
      shifts: [
        {
          publicId: shiftIds.night,
          name: "Night",
          nameLanguage: "en",
          secondName: "ليلية",
          repeats: "rotation",
          days: [{ kind: "off" }],
          worksOnHolidays: false,
          startsOn: "2026-04-01",
          nextChangeOn: null,
          createdAt: "2026-04-01T00:00:00.000Z",
          updatedAt: "2026-04-01T00:00:00.000Z",
        },
      ],
    });
    const panel = await ready();
    press("Only for a while", panel);
    await pickDate("From date", 0, /^Wednesday,? 30 December 2026$/);
    await pickDate("To date", 0, /^Thursday,? 31 December 2026$/);

    await reads(
      "After 31 Dec 2026, each person returns to their earlier Shift, or to no schedule.",
    );
    expect(effect()).toHaveTextContent("Day 1 of the Rotation is 30 Dec 2026.");
  });

  /**
   * @given A request that would assign nobody.
   * @when The preview is read.
   * @then Saving is not possible and the line says so.
   */
  it("cannot save when nobody would be assigned", async () => {
    const { network } = renderMany();
    network.on(PREVIEW_MANY, () =>
      previewed({ notAssigned: [refused(adel, "EMPLOYEE_LEFT")], unchanged: [omar, mona] }),
    );
    await tick("Omar Nabil", "Mona Hassan", "Laila Adel");
    const panel = openMany(3);
    await chooseShift(panel, /Night/);

    await reads("Nobody would be assigned.");
    expect(effect()).toHaveTextContent("Nobody will be notified.");
    expect(within(panel).getByRole("button", { name: /^Assign Shift to/ })).toBeDisabled();
  });
});

describe("A portal older than the server", () => {
  /**
   * @given An answer for many that is outside the contract.
   * @when The preview is read, in either language.
   * @then It asks for the page to be refreshed and offers nothing that cannot help.
   */
  it("asks for a refresh when the preview for many is outside the contract", async () => {
    const { network } = renderMany();
    network.on(PREVIEW_MANY, () => ({ status: 200, body: {} }));
    await tick("Omar Nabil", "Mona Hassan");
    const panel = openMany(2);
    await chooseShift(panel, /Night/);

    await reads("Refresh the page and try again.");
    expect(within(panel).queryByRole("button", { name: "Try again" })).not.toBeInTheDocument();
    expect(within(panel).getByRole("button", { name: /^Assign Shift to/ })).toBeDisabled();

    usePreferencesStore.setState({ locale: "ar" });
    await i18next.changeLanguage("ar");
    await waitFor(() => expect(panel).toHaveTextContent("حدّث الصفحة ثم حاول مرة أخرى."));
  });
});

describe("When access changes under the form for many", () => {
  /**
   * @given A Shift chosen for many, and changes then turned off.
   * @when The answers on screen are read again.
   * @then The panel says why and no preview is sent.
   */
  it("sends no preview for many once changes are turned off", async () => {
    const rendered = renderMany();
    const { network, queries } = rendered;
    const panel = await ready();

    await turnChangesOff(rendered);
    await waitFor(() => expect(panel).toHaveTextContent("Changes are turned off right now"));
    const previews = network.count(PREVIEW_MANY);
    await act(() => queries.invalidateQueries());

    expect(network.count(PREVIEW_MANY)).toBe(previews);
  });
});

describe("Many whose work would overlap", () => {
  /**
   * @given Seven people who would have overlapping work.
   * @when The preview is read.
   * @then They are grouped, each with a short reason, and the rest are folded away.
   */
  it("lists who would overlap and why", async () => {
    const { network } = renderMany();
    const others = Array.from({ length: 7 }, (_, at) => ({
      ...refused(
        listed(`0c4${at}0000-3333-4333-8333-333333333333`, `Person ${at}`),
        "WORK_PERIODS_CLASH",
      ),
      clash: clash(),
    }));
    network.on(PREVIEW_MANY, () => previewed({ assigned: [omar], notAssigned: others }));
    await ready();

    await reads("Would overlap other work");
    expect(effect()).toHaveTextContent("Person 0: overlap on Tuesday 5 Jan 2027, 05:00 to 06:00");
    const more = within(effect()).getByText("Show 2 more");
    expect(more.closest("details")).not.toHaveAttribute("open");
    expect(effect()).not.toHaveTextContent("Server English");
  });
});

describe("When nothing would change", () => {
  /**
   * @given Everyone chosen already has the Shift.
   * @when The preview is read.
   * @then It says that nobody would be assigned and why, and nothing can be saved.
   */
  it("cannot save when everyone already has it", async () => {
    const { network } = renderMany();
    network.on(PREVIEW_MANY, () => previewed({ unchanged: [omar, mona, adel] }));
    await tick("Omar Nabil", "Mona Hassan", "Laila Adel");
    const panel = openMany(3);
    await chooseShift(panel, /Night/);

    await reads("Nobody would be assigned.");
    expect(effect()).toHaveTextContent("3 people already have it.");
    expect(effect()).toHaveTextContent("Nobody will be notified.");
    expect(effect()).not.toHaveTextContent("cannot be assigned");
    expect(within(panel).getByRole("button", { name: /^Assign Shift to/ })).toBeDisabled();
    expect(network.count(ASSIGN_MANY)).toBe(0);
  });
});

describe("After saving for many", () => {
  /**
   * @given One of three refused.
   * @when It is saved, "Fix these" used and saved again.
   * @then The result stays, only the refused one is chosen with the Shift kept, and is sent.
   */
  it("shows who was not assigned and fixes them", async () => {
    const { network } = renderMany();
    network.on(ASSIGN_MANY, () => ({
      status: 200,
      body: outcome({
        assigned: [omar, mona],
        notAssigned: [refused(adel, "BEFORE_HIRE_DATE")],
      }),
    }));
    await ready();
    fireEvent.click(save());

    const report = await result();
    expect(report).toHaveTextContent("2 people were assigned Night.");
    expect(report).toHaveTextContent("1 person was not assigned");
    expect(report).toHaveTextContent(
      "Hired after the first day: Laila Adel (starts work 5 Jan 2025)",
    );
    expect(screen.queryByRole("region", { name: "Chosen people" })).not.toBeInTheDocument();
    await waitFor(() => expect(document.activeElement).toBe(report));

    network.on(PREVIEW_MANY, () => previewed({ assigned: [adel] }, 1, 0));
    press("Fix these", report);
    const panel = screen.getByRole("complementary");
    expect(panel).toHaveAccessibleName("Assign a Shift to 1 person");
    expect(within(panel).getByRole("radio", { name: /Night/ })).toBeChecked();
    await waitFor(() => expect(save()).toBeEnabled(), later);
    expect(sent(network, PREVIEW_MANY)).toMatchObject({ body: { userPublicIds: [lailaId] } });
    press("Close", panel);
    press("Discard", screen.getByRole("dialog"));
    expect(bar()).toHaveTextContent("1 person chosen");
  });

  /**
   * @given Everyone refused.
   * @when It is saved.
   * @then It does not read as a success.
   */
  it("says plainly when nobody was assigned", async () => {
    const { network } = renderMany();
    network.on(ASSIGN_MANY, () => ({
      status: 200,
      body: outcome({ notAssigned: [refused(adel, "BEFORE_TODAY")] }),
    }));
    await ready();
    fireEvent.click(save());

    const report = await result();
    expect(within(report).getByRole("heading")).toHaveTextContent("Nobody was assigned Night.");
    expect(report).not.toHaveTextContent("were assigned");
  });

  /**
   * @given A result.
   * @when It is closed.
   * @then The panel goes and nobody stays chosen.
   */
  it("stays until it is closed", async () => {
    renderMany();
    await ready();
    fireEvent.click(save());
    press("Done", await result());

    expect(screen.queryByRole("complementary")).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Chosen people" })).not.toBeInTheDocument();
  });

  /**
   * @given An answer with a reason the contract does not have.
   * @when The preview is read.
   * @then The check is said to have failed, and nothing can be saved.
   */
  it("does not take an answer with a reason outside the contract", async () => {
    const { network } = renderMany();
    network.on(PREVIEW_MANY, () =>
      previewed({ assigned: [omar], notAssigned: [refused(adel, "SOMETHING_NEW")] }),
    );
    await tick("Omar Nabil", "Laila Adel");
    await chooseShift(openMany(2), /Night/);

    await reads("Could not check this change.");
    expect(effect()).not.toHaveTextContent("SOMETHING_NEW");
    expect(screen.getByRole("button", { name: /^Assign Shift to 2/ })).toBeDisabled();
  });

  /**
   * @given Each reason, in either language.
   * @when It is refused.
   * @then It is said in that language.
   * @reviewed a25a3b35f1bf2545251e2fa4
   */
  it.each([
    ["EMPLOYEE_NOT_FOUND", "No longer in the Company's records", "لم يعد في سجلات الشركة"],
    ["EMPLOYEE_LEFT", "Has left the Company", "ترك العمل"],
    ["BEFORE_TODAY", "The first day has passed for them", "مضى أول يوم بالنسبة إليه"],
    ["BEFORE_HIRE_DATE", "Hired after the first day", "تاريخ تعيينه بعد أول يوم"],
    ["DELETED_SHIFT_WOULD_RETURN", "Would return to a deleted Shift", "سيعود إلى وردية محذوفة"],
    ["WORK_PERIODS_CLASH", "Would overlap other work", "سيتداخل مع عمل آخر"],
  ])("says %s", async (code, english, arabic) => {
    const { network } = renderMany();
    network.on(PREVIEW_MANY, () =>
      previewed({ assigned: [omar], notAssigned: [refused(adel, code)] }),
    );
    await ready();
    await reads(english);

    usePreferencesStore.setState({ locale: "ar" });
    await i18next.changeLanguage("ar");
    await waitFor(() => expect(screen.getByRole("complementary")).toHaveTextContent(arabic));
  });

  /**
   * @given A save that fails.
   * @when It is pressed twice and fails.
   * @then One request is sent, the choice and form are kept, and it says so.
   */
  it("sends a double press once and keeps everything when saving fails", async () => {
    const { network } = renderMany();
    network.on(ASSIGN_MANY, () => ({ status: 409, body: problemBody(409) }));
    const panel = await ready();
    fireEvent.click(save());
    fireEvent.click(save());

    expect(await within(panel).findByRole("alert", undefined, later)).toHaveTextContent(
      "Their Shifts changed meanwhile.",
    );
    expect(network.count(ASSIGN_MANY)).toBe(1);
    expect(within(panel).getByRole("radio", { name: /Night/ })).toBeChecked();
    expect(panel).toHaveAccessibleName("Assign a Shift to 3 people");
    await waitFor(() => expect(save()).toBeEnabled(), later);
  });

  /**
   * @given A chosen Shift not saved yet.
   * @when The panel is closed.
   * @then It asks first, and the choice of people stays either way.
   */
  it("asks before a changed form for many is closed", async () => {
    renderMany();
    await ready();
    press("Close");

    press("Discard", screen.getByRole("dialog"));
    expect(screen.queryByRole("complementary")).not.toBeInTheDocument();
    expect(bar()).toHaveTextContent("3 people chosen");
  });
});

describe("One person from the row", () => {
  /**
   * @given Others ticked.
   * @when The row's own action is used.
   * @then The form for that one person opens, as before.
   */
  it("still opens for that person alone", async () => {
    renderMany();
    await tick("Mona Hassan");
    const [button] = screen.getAllByRole("button", { name: "Assign Shift to Omar Nabil" });
    fireEvent.click(button as HTMLElement);

    expect(screen.getByRole("complementary")).toHaveAccessibleName("Assign a Shift to Omar Nabil");
    expect(bar()).toHaveTextContent("1 person chosen");
  });
});

const unconfirmed = "We could not confirm that this was saved.";
const nightShift = {
  publicId: shiftIds.night,
  name: "Night",
  nameLanguage: "en",
  secondName: "ليلية",
  repeats: "week",
  days: [{ kind: "off" }],
  worksOnHolidays: false,
  startsOn: "2026-04-01",
  nextChangeOn: null,
  createdAt: "2026-04-01T00:00:00.000Z",
  updatedAt: "2026-04-01T00:00:00.000Z",
};

describe("Choosing all, safely", () => {
  /** The page holds one of the three; reading them all waits to be released. */
  function slowly(network: ReturnType<typeof renderMany>["network"]) {
    let release = () => {};
    network.on(PEOPLE, (input) => {
      const { pageSize } = (input as { query: { pageSize: number } }).query;
      if (pageSize !== 200)
        return {
          status: 200,
          body: peopleSchedulesBody([scheduledPerson()], { totalItems: 3, totalPages: 1 }),
        };
      return new Promise((resolve) => {
        release = () =>
          resolve({ status: 200, body: peopleSchedulesBody(three(), { pageSize: 200 }) });
      });
    });
    return { release: () => release() };
  }

  /**
   * @given A search and both quick and Shift filters beside a Branch.
   * @when Everyone is chosen.
   * @then All of them are read under those same filters.
   */
  it("reads everyone under every filter", async () => {
    const { network } = renderMany({
      search: `?branch=${branchId}&q=a&shift=${shiftIds.office}&only=ends-soon`,
    });
    fireEvent.click(await screen.findByRole("button", { name: "Choose all 3" }));
    await waitFor(() => expect(bar()).toHaveTextContent("3 people chosen"));

    expect(sent(network, PEOPLE)).toMatchObject({
      query: {
        pageSize: 200,
        branchPublicId: branchId,
        search: "a",
        shiftPublicId: shiftIds.office,
        only: "ends-soon",
      },
    });
  });

  /**
   * @given Everyone of a Branch being read.
   * @when The filter changes before the answer.
   * @then Nobody is chosen from it.
   */
  it("drops an answer for filters that are gone", async () => {
    const { network, router } = renderMany({ search: `?branch=${branchId}` });
    const answer = slowly(network);
    fireEvent.click(await screen.findByRole("button", { name: "Choose all 3" }));
    await act(() =>
      router.navigate({ to: "/company/shift-assignments", search: { department: departmentId } }),
    );
    await waitFor(() => expect(network.count(PEOPLE)).toBeGreaterThan(2));
    answer.release();
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)));

    expect(screen.queryByRole("region", { name: "Chosen people" })).not.toBeInTheDocument();
  });

  /**
   * @given A new filter still loading.
   * @when The old total is still on screen.
   * @then "Choose all" cannot be used.
   */
  it("waits for the new total", async () => {
    const { network, router } = renderMany({ search: `?branch=${branchId}` });
    await screen.findByRole("button", { name: "Choose all 3" });
    network.on(PEOPLE, () => new Promise(() => {}));
    await act(() =>
      router.navigate({ to: "/company/shift-assignments", search: { department: departmentId } }),
    );

    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Choose all 3" })).toBeDisabled(),
    );
  });

  /**
   * @given Someone ticked on one page.
   * @when Another page is shown and someone there is ticked with Shift.
   * @then Only that one is added.
   */
  it("does not stretch a range across pages", async () => {
    const { network, router } = renderMany();
    await tick("Omar Nabil");
    network.on(PEOPLE, () => ({
      status: 200,
      body: peopleSchedulesBody([unscheduledPerson(), laila()]),
    }));
    await act(() => router.navigate({ to: "/company/shift-assignments", search: { page: 2 } }));
    await waitFor(() =>
      expect(screen.queryByRole("checkbox", { name: "Choose Omar Nabil" })).not.toBeInTheDocument(),
    );
    fireEvent.click(await box("Laila Adel"), { shiftKey: true });

    expect(bar()).toHaveTextContent("2 people chosen");
    expect(await box("Mona Hassan")).not.toBeChecked();
  });
});

describe("What the form for many sends and says", () => {
  /**
   * @given Several chosen.
   * @when The list of who is chosen is opened.
   * @then The names are drawn then, and not before.
   */
  it("draws the names only once the list is opened", async () => {
    renderMany();
    await tick("Omar Nabil", "Mona Hassan");
    const panel = openMany(2);
    expect(within(panel).queryByRole("button", { name: /^Leave out/ })).not.toBeInTheDocument();

    await openWho(panel, 2);
    expect(within(panel).getAllByRole("button", { name: /^Leave out/ })).toHaveLength(2);
  });

  /**
   * @given A Rotation, or a last day.
   * @when It is saved.
   * @then The request holds the days asked for and no cycle start of its own.
   */
  it.each(["week", "rotation"])("sends a last day for a %s Shift", async (repeats) => {
    const { network } = renderMany({ shifts: [{ ...nightShift, repeats }] });
    const panel = await ready();
    press("Only for a while", panel);
    await pickDate("From date", 0, /^Wednesday,? 30 December 2026$/);
    await pickDate("To date", 0, /^Thursday,? 31 December 2026$/);
    await waitFor(() => expect(save()).toBeEnabled(), later);
    fireEvent.click(save());
    await result();

    expect(sent(network, ASSIGN_MANY)).toEqual({
      body: {
        shiftPublicId: shiftIds.night,
        startsOn: "2026-12-30",
        endsOn: "2026-12-31",
        userPublicIds: [scheduledIds.omar, scheduledIds.mona, lailaId],
      },
    });
  });

  /**
   * @given Some assigned, some already so and one refused.
   * @when It is saved.
   * @then Only the refused stays ticked while the result is open, and nothing can be ticked.
   */
  it("unticks those it is done with at once", async () => {
    const { network } = renderMany({ search: `?branch=${branchId}` });
    network.on(ASSIGN_MANY, () => ({
      status: 200,
      body: outcome({
        assigned: [omar],
        unchanged: [mona],
        notAssigned: [refused(adel, "BEFORE_HIRE_DATE")],
      }),
    }));
    await ready();
    fireEvent.click(save());
    await result();

    expect(await box("Omar Nabil")).not.toBeChecked();
    expect(await box("Mona Hassan")).not.toBeChecked();
    expect(await box("Laila Adel")).toBeChecked();
    for (const checkbox of screen.getAllByRole("checkbox")) expect(checkbox).toBeDisabled();
    expect(screen.getByRole("button", { name: "Choose all 3" })).toBeDisabled();
  });

  /**
   * @given A result with someone refused.
   * @when It is closed by "Done", the cross or Escape.
   * @then Nobody it covered stays ticked, and ticking is possible again.
   */
  it.each([
    ["Done", (report: HTMLElement) => press("Done", report)],
    ["the cross", () => press("Close")],
    ["Escape", (report: HTMLElement) => fireEvent.keyDown(report, { key: "Escape" })],
  ])("unticks the refused when closed by %s", async (_how, close) => {
    const { network } = renderMany();
    network.on(ASSIGN_MANY, () => ({
      status: 200,
      body: outcome({ assigned: [omar, mona], notAssigned: [refused(adel, "EMPLOYEE_LEFT")] }),
    }));
    await ready();
    fireEvent.click(save());
    close(await result());

    expect(screen.queryByRole("complementary")).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Chosen people" })).not.toBeInTheDocument();
    expect(await box("Laila Adel")).not.toBeChecked();
    expect(await box("Laila Adel")).toBeEnabled();
  });

  /**
   * @given A save still being sent.
   * @when The list is looked at.
   * @then Nobody can be ticked, so that no tick is lost to "Fix these".
   */
  it("takes no ticks while saving", async () => {
    const { network } = renderMany();
    network.on(ASSIGN_MANY, () => new Promise(() => {}));
    await ready();
    fireEvent.click(save());

    await waitFor(async () => expect(await box("Omar Nabil")).toBeDisabled());
  });

  /**
   * @given A save whose answer never arrives.
   * @when It fails.
   * @then It says the save is unconfirmed, reads the list again, and says so until an edit.
   */
  it("does not claim a lost save failed", async () => {
    const { network } = renderMany();
    network.on(ASSIGN_MANY, () => {
      throw new Error("offline");
    });
    const panel = await ready();
    const reads = network.count(PEOPLE);
    fireEvent.click(save());

    expect(await within(panel).findByRole("alert", undefined, later)).toHaveTextContent(
      unconfirmed,
    );
    expect(network.count(PEOPLE)).toBeGreaterThan(reads);
    await waitFor(() => expect(save()).toBeEnabled(), later);
    expect(panel).toHaveTextContent(unconfirmed);
    await openWho(panel, 3);
    press("Leave out Laila Adel", panel);
    expect(panel).not.toHaveTextContent(unconfirmed);
  });

  /**
   * @given A preview refused because the Shift is gone.
   * @when It is read.
   * @then The Shifts are read again and another is asked for.
   */
  it("asks for another Shift when the preview finds it gone", async () => {
    const { network } = renderMany();
    network.on(PREVIEW_MANY, () => {
      network.on("GET /api/v1/company/shifts", () => ({
        status: 200,
        body: { items: [{ ...nightShift, publicId: shiftIds.office, name: "Office" }] },
      }));
      return { status: 404, body: problemBody(404) };
    });
    await tick("Omar Nabil", "Mona Hassan");
    const panel = openMany(2);
    await chooseShift(panel, /Night/);

    await waitFor(
      () => expect(panel).toHaveTextContent("This Shift is no longer available."),
      later,
    );
  });

  /**
   * @given A preview refused for a reason of its own.
   * @when It is read.
   * @then The reason is said, with nothing to try again unchanged.
   */
  it("says why a preview was refused", async () => {
    const { network } = renderMany();
    network.on(PREVIEW_MANY, () => ({
      status: 422,
      body: problemBody(422, { invalidParams: ["userPublicIds"] }),
    }));
    await tick("Omar Nabil", "Mona Hassan");
    const panel = openMany(2);
    await chooseShift(panel, /Night/);

    expect(await within(panel).findByRole("alert", undefined, later)).toHaveTextContent(
      "Up to 1,000 people can be assigned at a time.",
    );
    expect(within(panel).queryByRole("button", { name: "Try again" })).not.toBeInTheDocument();
  });

  /**
   * @given A reader without the permission to assign.
   * @when Two people are chosen.
   * @then It says so, and nothing is previewed.
   */
  it("says who may not assign", async () => {
    const { network } = renderMany({
      permissions: ["company-shifts:read", "company-access-policies:read"],
    });
    await tick("Omar Nabil", "Mona Hassan");
    const panel = openMany(2);

    expect(panel).toHaveTextContent("You need access to assign Shifts.");
    expect(network.count(PREVIEW_MANY)).toBe(0);
  });

  /**
   * @given Several chosen.
   * @when The panel is open.
   * @then No other button for those chosen is beside it, and it returns to it when closed.
   */
  it("hides the bar behind the panel and gives the focus back to it", async () => {
    renderMany();
    await tick("Omar Nabil", "Mona Hassan");
    openMany(2);
    expect(screen.queryByRole("region", { name: "Chosen people" })).not.toBeInTheDocument();

    press("Close");
    await waitFor(() =>
      expect(document.activeElement).toHaveAccessibleName("Assign Shift to the 2 chosen"),
    );
  });

  /**
   * @given Three chosen in the panel.
   * @when One is left out, down to nobody.
   * @then The focus goes to the next one, and never out of the panel.
   */
  it("moves the focus on when someone is left out", async () => {
    renderMany();
    await tick("Omar Nabil", "Mona Hassan", "Laila Adel");
    const panel = openMany(3);
    await openWho(panel, 3);
    press("Leave out Mona Hassan", panel);
    await waitFor(() =>
      expect(document.activeElement).toHaveAccessibleName("Leave out Laila Adel"),
    );
    press("Leave out Laila Adel", panel);
    await waitFor(() => expect(document.activeElement?.textContent).toBe("Who (1 person)"));
    press("Leave out Omar Nabil", panel);
    await waitFor(() => expect(panel.contains(document.activeElement)).toBe(true));
  });

  /**
   * @given Two chosen, in Arabic.
   * @when The bar and the panel are read.
   * @then The number two is written as a figure in the title and both buttons.
   */
  it("writes two as a figure in Arabic", async () => {
    renderMany();
    await tick("Omar Nabil", "Mona Hassan");
    usePreferencesStore.setState({ locale: "ar" });
    await i18next.changeLanguage("ar");
    const region = await screen.findByRole("region", { name: "الموظفون المختارون" });
    expect(region).toHaveTextContent("تم اختيار 2 من الموظفين");
    fireEvent.click(within(region).getAllByRole("button")[1] as HTMLElement);
    const panel = screen.getByRole("complementary");

    expect(panel).toHaveAccessibleName("تعيين وردية لـ 2 من الموظفين");
    expect(panel).toHaveTextContent("تعيين الوردية لـ 2 من الموظفين");
  });
});
