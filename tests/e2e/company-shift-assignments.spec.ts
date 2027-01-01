import { expect, type Locator, type Page, test } from "@playwright/test";

import arShared from "../../public/locales/ar/organization.json" with { type: "json" };
import ar from "../../public/locales/ar/shift-assignments.json" with { type: "json" };
import enShared from "../../public/locales/en/organization.json" with { type: "json" };
import en from "../../public/locales/en/shift-assignments.json" with { type: "json" };
import { companySessionFixture } from "../../src/test/audience-fixtures";
import { noTeam } from "../../src/test/schedule-fixtures";
import {
  assignedShiftBody,
  assignmentPreviewBody,
  peopleSchedulesBody,
  period,
  scheduledIds,
  type ScheduledPerson,
  scheduledPerson,
  shiftIds,
  unscheduledPerson,
} from "../../src/test/shift-assignment-fixtures";

const at = "2026-04-01T00:00:00.000Z";
const normal = { kind: "onsite", periods: [{ start: "09:00", end: "17:00" }] };
const off = { kind: "off" };
const night = {
  publicId: shiftIds.night,
  name: "Night",
  nameLanguage: "en",
  secondName: "ليلية",
  repeats: "week",
  days: [normal, normal, normal, normal, normal, off, off],
  worksOnHolidays: false,
  startsOn: "2026-04-01",
  nextChangeOn: null,
  createdAt: at,
  updatedAt: at,
};

async function open(page: Page, arabic: boolean, others: ScheduledPerson[] = []) {
  const session = companySessionFixture({
    permissions: ["company-shifts:assign", "company-shifts:read", "company-access-policies:read"],
  });
  await page.clock.setFixedTime(new Date("2026-12-29T09:00:00Z"));
  await page.setViewportSize(arabic ? { width: 390, height: 844 } : { width: 1280, height: 900 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.addInitScript(
    ({ session, arabic }) => {
      localStorage.setItem(
        "hrms-company-session:v1",
        JSON.stringify({
          version: 1,
          state: {
            audience: "company",
            generation: "company-generation",
            eventKind: "replacement",
            session,
          },
        }),
      );
      localStorage.setItem(
        "hrms-preferences:v2",
        JSON.stringify({
          version: 2,
          state: { locale: arabic ? "ar" : "en", theme: arabic ? "dark" : "light", scopes: {} },
        }),
      );
    },
    { session, arabic },
  );
  const sent: unknown[] = [];
  await page.route("**/api/v1/**", async (route) => {
    const request = route.request();
    const key = `${request.method()} ${new URL(request.url()).pathname}`;
    const person = `/api/v1/company/users/${scheduledIds.mona}/shift-assignments`;
    if (key === "GET /api/v1/company/me") return route.fulfill({ json: session.user });
    if (key === "GET /api/v1/company/me/team-schedule") return route.fulfill({ json: noTeam });
    if (key === "GET /api/v1/company/notifications/unread-count")
      return route.fulfill({ json: { unreadCount: 0 } });
    if (key === "GET /api/v1/company/notifications")
      return route.fulfill({ json: { items: [], nextCursor: null, hasMore: false } });
    if (key === "GET /api/v1/company/access-policy")
      return route.fulfill({ json: { mode: "NORMAL", reason: null, effectiveUntil: null } });
    if (key === "GET /api/v1/company/shifts") return route.fulfill({ json: { items: [night] } });
    if (key === "GET /api/v1/company/shift-assignments/people")
      return route.fulfill({
        json: peopleSchedulesBody([scheduledPerson(), unscheduledPerson(), ...others]),
      });
    if (key.endsWith("/shift-assignments/preview"))
      return route.fulfill({ json: assignmentPreviewBody() });
    if (key === `POST ${person}`) {
      sent.push(JSON.parse(request.postData() ?? ""));
      return route.fulfill({ status: 201, json: assignedShiftBody() });
    }
    throw new Error(`Unexpected operation ${key}`);
  });
  return sent;
}

/**
 * @given Someone who may assign Shifts, and a person with no schedule.
 * @when They choose the person, pick a Shift and save, in either reading direction.
 * @then The preview is shown first, one request is sent, and focus returns to the person.
 */
test("assigns a Shift to one person and returns to the list", async ({ page }, info) => {
  const arabic = info.project.name === "chromium-rtl";
  const copy = arabic ? ar : en;
  const named = (text: string) => text.replace("{{name}}", "Mona Hassan");
  const sent = await open(page, arabic);
  await page.goto("/company/shift-assignments");
  await expect(page.getByRole("heading", { level: 1, name: copy.title })).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("dir", arabic ? "rtl" : "ltr");

  const person = page.getByRole("button", { name: named(copy["list.choose"]) });
  await person.click();
  const panel = page.getByRole("complementary", { name: named(copy["panel.title"]) });
  await panel.getByRole("button", { name: copy["panel.close"] }).click();
  await expect(person).toBeFocused();
  await person.click();
  const save = panel.getByRole("button", { name: copy["panel.save"] });
  await expect(save).toBeDisabled();
  await panel.getByRole("radio", { name: arabic ? /ليلية/ : /Night/ }).check();
  await expect(panel.getByRole("region", { name: copy["panel.what"] })).toContainText(
    arabic ? "ليلية" : "Mona Hassan works Night",
  );
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1),
  ).toBe(true);
  await save.click();

  await expect(panel).toBeHidden();
  await expect(person).toBeFocused();
  expect(sent).toEqual([{ shiftPublicId: shiftIds.night, startsOn: "2026-12-29" }]);
});

/**
 * @given A list longer than a desktop screen, shown from its top or scrolled to its end.
 * @when The second or the last person is chosen with the pointer, and a Shift picked.
 * @then The page stays where it was, with the focus moved into the panel.
 */
test("choosing a person on a desktop does not move the page", async ({ page }, info) => {
  const arabic = info.project.name === "chromium-rtl";
  const copy = arabic ? ar : en;
  const others = Array.from({ length: 20 }, (_, at) =>
    scheduledPerson({
      publicId: `0b3${String(at).padStart(5, "0")}-1111-4111-8111-111111111111`,
      name: `Person ${at}`,
    }),
  );
  await open(page, arabic, others);
  await page.setViewportSize({ width: 1366, height: 860 });
  const scrolled = () => page.getByRole("main").evaluate((main) => main.scrollTop);
  const clickAt = async (target: Locator) => {
    const box = await target.boundingBox();
    if (!box) throw new Error("Not on screen");
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  };

  for (const [name, toEnd] of [
    ["Mona Hassan", false],
    ["Person 19", true],
  ] as const) {
    await page.goto("/company/shift-assignments");
    const person = page.getByRole("button", {
      name: copy["list.choose"].replace("{{name}}", name),
    });
    await expect(person).toBeVisible();
    if (toEnd) await person.scrollIntoViewIfNeeded();
    const before = await scrolled();
    expect(before > 0).toBe(toEnd);
    await clickAt(person);
    const panel = page.getByRole("complementary", {
      name: copy["panel.title"].replace("{{name}}", name),
    });
    await expect(panel).toBeFocused();
    expect(await scrolled()).toBe(before);
    const night = panel.getByRole("radio", { name: arabic ? /ليلية/ : /Night/ });
    await clickAt(night);
    await expect(panel.getByRole("region", { name: copy["panel.what"] })).toContainText(
      arabic ? "ليلية" : "works Night",
    );
    expect(await scrolled()).toBe(before);
  }
});

/**
 * @given Two people, one of whom cannot be assigned from today.
 * @when Both are ticked and saved, then "Fix these" is used and saved again, in either direction.
 * @then The result names who was not assigned, and only they are sent the second time.
 */
test("assigns a Shift to many people and fixes a refusal", async ({ page }, info) => {
  const arabic = info.project.name === "chromium-rtl";
  const copy = arabic ? ar : en;
  await open(page, arabic);
  const omar = { publicId: scheduledIds.omar, name: "Omar Nabil" };
  const mona = { publicId: scheduledIds.mona, name: "Mona Hassan" };
  const sent: unknown[] = [];
  const refusedOnce = {
    assigned: [omar],
    unchanged: [],
    notAssigned: [{ ...mona, code: "BEFORE_HIRE_DATE", message: "Hired later" }],
  };
  await page.route("**/api/v1/company/shift-assignments/bulk**", async (route) => {
    const fixing = sent.length > 0;
    const answer = fixing ? { assigned: [mona], unchanged: [], notAssigned: [] } : refusedOnce;
    if (route.request().url().endsWith("/preview"))
      return route.fulfill({ json: { ...answer, notified: { employees: 1, managers: 1 } } });
    sent.push(JSON.parse(route.request().postData() ?? ""));
    return route.fulfill({ json: answer });
  });
  await page.goto("/company/shift-assignments");

  for (const { name } of [omar, mona])
    await page.getByRole("checkbox", { name: copy["many.tick"].replace("{{name}}", name) }).check();
  const bar = page.getByRole("region", { name: copy["many.chosenLabel"] });
  await bar.getByRole("button", { name: copy["many.assign"].replace("{{count}}", "2") }).click();
  const panel = page
    .getByRole("complementary")
    .filter({ has: page.getByRole("button", { name: copy["panel.close"] }) });
  await panel.getByRole("radio", { name: arabic ? /ليلية/ : /Night/ }).check();
  const save = panel.getByRole("button", { name: arabic ? /^تعيين الوردية/ : /^Assign Shift to/ });
  await expect(save).toBeEnabled();
  await save.click();

  const result = panel.getByRole("region", { name: copy["result.label"] });
  await expect(result).toContainText(copy["reason.BEFORE_HIRE_DATE"]);
  await expect(result).toContainText("Mona Hassan");
  await expect(result).toBeFocused();
  await result.getByRole("button", { name: copy["result.fix"] }).click();
  await expect(save).toBeEnabled();
  await save.click();
  await expect(result).not.toContainText("Mona Hassan");
  await result.getByRole("button", { name: copy["result.done"] }).click();
  await expect(panel).toBeHidden();

  expect(sent).toEqual([
    {
      shiftPublicId: shiftIds.night,
      startsOn: "2026-12-29",
      userPublicIds: [omar.publicId, mona.publicId],
    },
    { shiftPublicId: shiftIds.night, startsOn: "2026-12-29", userPublicIds: [mona.publicId] },
  ]);
});

/** Monday's night shift still running at 05:00 on Tuesday, the day someone would start. */
const lastNight = {
  earlier: {
    start: { date: "2026-12-28", time: "22:00" },
    end: { date: "2026-12-29", time: "06:00" },
  },
  later: {
    start: { date: "2026-12-29", time: "05:00" },
    end: { date: "2026-12-29", time: "13:00" },
  },
  changed: "later",
  overlap: {
    start: { date: "2026-12-29", time: "05:00" },
    end: { date: "2026-12-29", time: "06:00" },
  },
  earliestStart: { date: "2026-12-29", time: "06:00" },
};

/**
 * @given A person whose night work is still running on the day a Shift would start.
 * @when The Shift is picked, and the day after is taken instead, in either reading direction.
 * @then The overlap is said in words, and the offered day leaves nothing in the way of saving.
 */
test("explains overlapping work and starts the day after", async ({ page }, info) => {
  const arabic = info.project.name === "chromium-rtl";
  const copy = arabic ? ar : en;
  const shared = arabic ? arShared : enShared;
  const sent = await open(page, arabic);
  await page.route("**/shift-assignments/preview", async (route) => {
    const { startsOn } = JSON.parse(route.request().postData() ?? "");
    if (startsOn !== "2026-12-29") return route.fallback();
    return route.fulfill({
      status: 422,
      contentType: "application/problem+json",
      json: {
        type: "about:blank",
        title: "Unprocessable",
        status: 422,
        detail: "Server English",
        instance: "/e2e",
        traceId: "a".repeat(32),
        invalidParams: ["startsOn"],
        code: "WORK_PERIODS_CLASH",
        clashes: [lastNight],
        clashesTotal: 4,
      },
    });
  });
  await page.goto("/company/shift-assignments");
  await page
    .getByRole("button", { name: copy["list.choose"].replace("{{name}}", "Mona Hassan") })
    .click();
  const panel = page.getByRole("complementary", {
    name: copy["panel.title"].replace("{{name}}", "Mona Hassan"),
  });
  await panel.getByRole("radio", { name: arabic ? /ليلية/ : /Night/ }).check();

  const alert = panel.getByRole("alert");
  await expect(alert).toContainText("Mona Hassan");
  await expect(alert).toContainText(shared["shifts.clash.wayOn.assign"]);
  await expect(alert).not.toContainText("Server English");
  const save = panel.getByRole("button", { name: copy["panel.save"] });
  await expect(save).toBeDisabled();
  const instead = alert.getByRole("button", {
    name: new RegExp(shared["shifts.clash.startInstead"].split("{{day}}")[0] ?? ""),
  });
  await instead.focus();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1),
  ).toBe(true);
  await instead.press("Enter");

  await expect(alert).toBeHidden();
  await save.click();
  await expect(panel).toBeHidden();
  expect(sent).toEqual([{ shiftPublicId: shiftIds.night, startsOn: "2026-12-30" }]);
});

const plannedNight = period("night", "2027-01-03", "2027-01-09");
/** Office until the night week planned from 3 January. */
const planning = () =>
  scheduledPerson({
    periods: [period("office", "2026-12-27", "2027-01-02"), plannedNight],
    assignments: [
      {
        publicId: plannedNight.assignmentPublicId ?? "",
        shiftPublicId: shiftIds.night,
        shiftName: "Night",
        shiftNameLanguage: "en",
        shiftSecondName: "ليلية",
        startsOn: "2027-01-03",
        endsOn: "2027-01-09",
        cycleStartsOn: null,
        state: "SCHEDULED",
        cancelledAt: null,
      },
    ],
  });

/**
 * @given A night week planned, on the board in either reading direction.
 * @when It is dragged and escaped, dropped and put back, then moved by keyboard.
 * @then Nothing is saved, the plan is drawn where it was let go, and each way back restores it.
 */
test("moves a planned Shift on the board", async ({ page }, info) => {
  const arabic = info.project.name === "chromium-rtl";
  const copy = arabic ? ar : en;
  const sent = await open(page, arabic);
  await page.setViewportSize({ width: 1366, height: 860 });
  await page.route("**/api/v1/company/shift-assignments/people**", (route) =>
    route.fulfill({ json: peopleSchedulesBody([planning(), unscheduledPerson()]) }),
  );
  const previewed: unknown[] = [];
  await page.route("**/shift-assignments/preview", (route) => {
    const asked = JSON.parse(route.request().postData() ?? "");
    previewed.push(asked);
    // What the server would answer: the moved week replaced, Office around it.
    const day = (date: string, offset: number) =>
      new Date(Date.parse(date) + offset * 86_400_000).toISOString().slice(0, 10);
    return route.fulfill({
      json: assignmentPreviewBody({
        periods: [
          period("office", "2026-12-27", day(asked.startsOn, -1)),
          period("night", asked.startsOn, asked.endsOn, null),
          period("office", day(asked.endsOn, 1)),
        ],
        replacedPublicIds: [asked.replacesPublicId],
      }),
    });
  });
  await page.goto("/company/shift-assignments?view=board");
  const grid = page.getByRole("grid", { name: copy["board.label"] });
  const row = grid.getByRole("row", { name: "Omar Nabil" });
  const bar = row.locator(`[data-bar="${plannedNight.assignmentPublicId}"]`);
  const panel = page.getByRole("complementary", {
    name: copy["panel.move"]
      .replace("{{shift}}", arabic ? "ليلية" : "Night")
      .replace("{{name}}", "Omar Nabil"),
  });
  const before = await bar.boundingBox();
  if (!before) throw new Error("The planned Shift is not drawn");
  const day = before.width / 7;
  const forward = arabic ? -1 : 1;
  const y = before.y + before.height / 2;
  const from = before.x + before.width / 2;
  // The cursor follows what a press here would do.
  await page.mouse.move(from, y);
  await expect(row.locator("[data-track]")).toHaveCSS("cursor", "grab");
  await page.mouse.move(before.x + before.width - 3 * forward, y);
  const drag = async () => {
    await page.mouse.move(from, y);
    await page.mouse.down();
    await page.mouse.move(from + forward * day * 2, y, { steps: 8 });
    await expect(page.locator("[data-drag-label]")).toBeVisible();
  };

  await drag();
  await page.keyboard.press("Escape");
  await page.mouse.up();
  await expect(panel).toBeHidden();
  await expect(page.locator("[data-ghost]")).toHaveCount(0);

  await drag();
  await page.mouse.up();
  await expect(panel).toBeVisible();
  await expect(row.locator("[data-plan]")).toBeVisible();
  await expect(panel.getByText(arabic ? /دوام المكتب|المكتب/ : /Office/).last()).toBeVisible();
  const planned = await row.locator("[data-plan]").boundingBox();
  // Two days later, to the reading side.
  expect(Math.round(((planned?.x ?? 0) - before.x) / day)).toBe(forward * 2);
  await expect
    .poll(() => previewed.at(-1))
    .toMatchObject({
      startsOn: "2027-01-05",
      endsOn: "2027-01-11",
      replacesPublicId: plannedNight.assignmentPublicId,
    });
  await panel.getByRole("button", { name: copy["board.putBack"] }).click();
  await expect(panel).toBeHidden();
  await expect(row.locator("[data-plan]")).toHaveCount(0);

  await grid.locator('[role="gridcell"][tabindex="0"]').focus();
  const later = arabic ? "ArrowLeft" : "ArrowRight";
  for (let step = 0; step < 5; step += 1) await page.keyboard.press(later);
  await page.keyboard.press("m");
  await page.keyboard.press(later);
  await page.keyboard.press("Enter");
  await expect.poll(() => previewed.at(-1)).toMatchObject({ startsOn: "2027-01-04" });
  await expect(panel).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(panel).toBeHidden();
  expect(sent).toEqual([]);
});

/** The first board row and twenty more, enough to scroll both ways. */
const crowd = () => [
  planning(),
  unscheduledPerson(),
  ...Array.from({ length: 20 }, (_, at) => ({
    ...unscheduledPerson(),
    publicId: `0c000000-0000-4000-8000-${String(at).padStart(12, "0")}`,
    name: `Person ${at + 1}`,
  })),
];

async function crowdedBoard(page: Page, arabic: boolean) {
  await open(page, arabic);
  await page.route("**/api/v1/company/shift-assignments/people**", (route) =>
    route.fulfill({ json: peopleSchedulesBody(crowd()) }),
  );
}

/**
 * @given A board too big for its window, in either reading direction.
 * @when The keyboard walks to the far edges and back to the first day.
 * @then The day it stands on is never under the names or the dates.
 */
test("keeps the focused day clear of the names and dates", async ({ page }, info) => {
  const arabic = info.project.name === "chromium-rtl";
  const copy = arabic ? ar : en;
  await crowdedBoard(page, arabic);
  await page.setViewportSize({ width: 800, height: 600 });
  await page.goto("/company/shift-assignments?view=board");
  const grid = page.getByRole("grid", { name: copy["board.label"] });
  await grid.locator('[role="gridcell"][tabindex="0"]').focus();
  const later = arabic ? "ArrowLeft" : "ArrowRight";
  const earlier = arabic ? "ArrowRight" : "ArrowLeft";
  const press = async (key: string, times: number) => {
    for (let step = 0; step < times; step += 1) await page.keyboard.press(key);
  };

  /** How far the focused day reaches under the names and under the dates. */
  const hidden = () =>
    grid.evaluate((element, rtl) => {
      const cell = document.activeElement?.getBoundingClientRect();
      const corner = element.querySelector('[role="columnheader"]')?.getBoundingClientRect();
      if (!cell || !corner) return null;
      const names = rtl ? cell.right - corner.left : corner.right - cell.left;
      return [Math.max(0, Math.round(names)), Math.max(0, Math.round(corner.bottom - cell.top))];
    }, arabic);

  await press(later, 27);
  await press("ArrowDown", 20);
  await press("ArrowUp", 12);
  await press(earlier, 27);
  await expect.poll(hidden).toEqual([0, 0]);
});

test.describe("on a touch screen", () => {
  test.use({ hasTouch: true });

  /**
   * @given A phone, where the form covers the page.
   * @when A day of the board is tapped.
   * @then The form opens and the same tap picks nothing on it.
   */
  test("opens the form from a tap without pressing into it", async ({ page }, info) => {
    const arabic = info.project.name === "chromium-rtl";
    const copy = arabic ? ar : en;
    await crowdedBoard(page, arabic);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/company/shift-assignments?view=board");
    const grid = page.getByRole("grid", { name: copy["board.label"] });
    const track = grid.getByRole("row", { name: "Mona Hassan" }).locator("[data-track]");
    const panel = page.getByRole("complementary", { name: /Mona Hassan/ });
    await page.evaluate(() => {
      const seen = window as never as { landed: string[] };
      seen.landed = [];
      // What each tap's click lands on.
      const note = ({ target }: Event) =>
        seen.landed.push((target as Element).closest("[data-track]") ? "board" : "elsewhere");
      document.addEventListener("click", note, true);
    });
    const box = await track.boundingBox();
    if (!box) throw new Error("The row is not drawn");

    await page.touchscreen.tap(box.x + box.width * 0.6, box.y + box.height / 2);

    await expect(panel).toBeVisible();
    await page.waitForTimeout(300);
    expect(await page.evaluate(() => (window as never as { landed: string[] }).landed)).toEqual([
      "board",
    ]);
  });

  /**
   * @given A tablet, where the form covers the page.
   * @when A day of the board is held long enough to pick up and then let go.
   * @then The form opens and no click follows to press into it.
   */
  test("opens the form from a slow tap without pressing into it", async ({ page }, info) => {
    const arabic = info.project.name === "chromium-rtl";
    const copy = arabic ? ar : en;
    await crowdedBoard(page, arabic);
    await page.setViewportSize({ width: 800, height: 900 });
    await page.goto("/company/shift-assignments?view=board");
    const grid = page.getByRole("grid", { name: copy["board.label"] });
    const track = grid.getByRole("row", { name: "Mona Hassan" }).locator("[data-track]");
    const panel = page.getByRole("complementary", { name: /Mona Hassan/ });
    await page.evaluate(() => {
      const seen = window as never as { clicks: number };
      seen.clicks = 0;
      document.addEventListener("click", () => (seen.clicks += 1), true);
    });
    const box = await track.boundingBox();
    if (!box) throw new Error("The row is not drawn");
    const touch = await page.context().newCDPSession(page);
    // The track runs past the window, so near its start.
    const point = { x: arabic ? box.x + box.width - 100 : box.x + 100, y: box.y + box.height / 2 };

    await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [point] });
    // Past the hold that picks a day up, and short of the browser's own long press.
    await page.waitForTimeout(400);
    await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });

    await expect(panel).toBeVisible();
    await page.waitForTimeout(300);
    expect(await page.evaluate(() => (window as never as { clicks: number }).clicks)).toBe(0);
  });
});

const recordIds = {
  night: "0e000000-0000-4000-8000-000000000002",
  office: "0e000000-0000-4000-8000-000000000003",
};
const recorded = (publicId: string, startsOn: string, endsOn: string | null) => ({
  publicId,
  shiftPublicId: shiftIds.night,
  shiftName: "Night",
  shiftNameLanguage: "en",
  shiftSecondName: "ليلية",
  startsOn,
  endsOn,
  cycleStartsOn: null,
  state: endsOn ? "ENDED" : "ACTIVE",
  cancelledAt: null,
});

/**
 * @given Someone who may correct the past, and a person with two past Shifts.
 * @when They open the history, move one's first day and remove the other, in either direction.
 * @then Each shows what would change before it is saved, and is sent once with its reason.
 */
test("corrects and removes a past Shift from the history", async ({ page }, info) => {
  const arabic = info.project.name === "chromium-rtl";
  const copy = arabic ? ar : en;
  const named = (text: string) => text.replace("{{name}}", "Mona Hassan");
  await open(page, arabic);
  const session = companySessionFixture({
    permissions: [
      "company-shifts:assign",
      "company-shifts:correct",
      "company-shifts:read",
      "company-access-policies:read",
    ],
  });
  await page.addInitScript((session) => {
    const stored = JSON.parse(localStorage.getItem("hrms-company-session:v1") ?? "");
    stored.state.session = session;
    localStorage.setItem("hrms-company-session:v1", JSON.stringify(stored));
  }, session);
  await page.route("**/api/v1/company/me", (route) => route.fulfill({ json: session.user }));
  const sent: unknown[] = [];
  const base = `**/api/v1/company/users/${scheduledIds.mona}`;
  const history = { addedByCorrection: null, corrected: null };
  await page.route(`${base}/shift-assignments`, (route) =>
    route.fulfill({
      json: {
        items: [
          {
            ...recorded(recordIds.night, "2026-11-01", "2026-11-30"),
            chosenEndsOn: "2026-11-30",
            ...history,
          },
          { ...recorded(recordIds.office, "2026-12-01", null), chosenEndsOn: null, ...history },
        ],
        periods: [],
      },
    }),
  );
  await page.route(`${base}/day-changes**`, (route) =>
    route.fulfill({
      json: {
        items: [],
        meta: { mode: "page", page: 1, pageSize: 100, totalItems: 0, totalPages: 0 },
      },
    }),
  );
  await page.route(`${base}/shift-assignments/corrections/preview`, (route) =>
    route.fulfill({
      json: assignmentPreviewBody({
        currentPeriods: [period("night", "2026-11-01", "2026-11-30")],
        periods: [period("night", "2026-11-09", "2026-11-30", null)],
        replacedPublicIds: [recordIds.night],
        notified: { employee: true, manager: true },
      }),
    }),
  );
  await page.route(`${base}/shift-assignments/corrections`, (route) => {
    sent.push(JSON.parse(route.request().postData() ?? ""));
    return route.fulfill({ json: recorded(recordIds.night, "2026-11-01", "2026-11-30") });
  });
  await page.goto("/company/shift-assignments");

  await page.getByRole("button", { name: named(copy["list.choose"]) }).click();
  await page.getByRole("button", { name: copy["history.button"] }).click();
  const panel = page.getByRole("complementary", { name: named(copy["history.title"]) });
  const list = panel.getByRole("list", { name: copy["history.list"] });
  await expect(list.getByRole("listitem")).toHaveCount(2);
  const ended = list.getByRole("listitem").filter({ hasText: copy["history.state.ENDED"] });
  const effect = panel.getByRole("region", { name: copy["correct.effect"] });
  const save = panel.getByRole("button", { name: copy["correct.save"] });
  const saved = panel.getByRole("status").filter({ hasText: copy["history.corrected"] });
  const fits = () =>
    page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);

  await ended.getByRole("button", { name: copy["history.correct"] }).click();
  await panel.getByRole("radio", { name: arabic ? /ليلية/ : /Night/ }).check();
  await panel.locator("#correct-from").click();
  const picker = page.getByRole("dialog").last();
  await picker.locator('[role="grid"] button').nth(8).click();
  await picker.getByRole("button").last().click();
  await expect(effect).toContainText(copy["list.noSchedule"]);
  await expect(save).toBeDisabled();
  await panel.getByRole("textbox", { name: copy["correct.reason"] }).fill("Started a week later");
  expect(await fits()).toBe(true);
  await save.click();
  await expect(saved).toBeFocused();

  await ended.getByRole("button", { name: copy["history.remove"] }).click();
  await expect(effect).toContainText(copy["list.noSchedule"]);
  await panel.getByRole("textbox", { name: copy["correct.reason"] }).fill("Given by mistake");
  await save.click();
  await expect(saved).toBeFocused();

  expect(sent).toEqual([
    {
      replacesPublicId: recordIds.night,
      assignment: { shiftPublicId: shiftIds.night, startsOn: "2026-11-09", endsOn: "2026-11-30" },
      reason: "Started a week later",
    },
    { replacesPublicId: recordIds.night, reason: "Given by mistake" },
  ]);
});
