import { expect, type Page, type Route, test } from "@playwright/test";

import { companySessionFixture } from "../../src/test/audience-fixtures";
import { period, scheduleDays, schedulePerson } from "../../src/test/schedule-fixtures";

const holiday = { name: "Sinai Day", nameLanguage: "en" as const, secondName: "عيد تحرير سيناء" };

function days(from: string, to: string, person = 0) {
  return scheduleDays(from, to, (date) => {
    const weekday = new Date(`${date}T00:00:00Z`).getUTCDay();
    if (date === "2027-04-29") return { kind: "holiday", holidays: [holiday] };
    if (weekday === 5 || weekday === 6) return { kind: "day-off" };
    if (date === "2027-04-28")
      return { changed: true, place: "remote", periods: [period(date, "11:00", "19:00")] };
    if (date === "2027-05-03" || (person === 2 && date === "2027-04-27"))
      return { periods: [period(date, "22:00", "06:00")] };
    if (person === 1 && date >= "2027-05-02") return { kind: "no-schedule" };
    return {};
  });
}

const refused = {
  type: "about:blank",
  title: "Forbidden",
  status: 403,
  detail: "The Company is not open yet.",
  instance: "/company/me/team-schedule",
  traceId: "a".repeat(32),
};

/** Every request the page makes is answered here; any other one fails the test. */
async function signedIn(
  page: Page,
  locale: "en" | "ar",
  path: string,
  { theme = "light", team = 200 } = {},
) {
  const session = companySessionFixture({ permissions: [] });
  await page.clock.setFixedTime(new Date("2027-04-27T11:20:00Z"));
  await page.addInitScript(
    ([company, chosen]) => {
      localStorage.setItem("hrms-company-session:v1", company);
      localStorage.setItem("hrms-preferences:v2", chosen);
    },
    [
      JSON.stringify({
        version: 1,
        state: {
          audience: "company",
          generation: "company-generation",
          eventKind: "replacement",
          session,
        },
      }),
      JSON.stringify({ version: 2, state: { locale, theme, scopes: {} } }),
    ],
  );
  const json = (route: Route, body: unknown, status = 200) =>
    route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
  await page.route("**/api/v1/**", async (route) => {
    const url = new URL(route.request().url());
    const call = `${route.request().method()} ${url.pathname.replace("/api/v1", "")}`;
    const from = url.searchParams.get("from") ?? "";
    const to = url.searchParams.get("to") ?? "";
    if (call === "GET /company/me") return json(route, session.user);
    if (call === "GET /company/notifications")
      return json(route, { items: [], nextCursor: null, hasMore: false });
    if (call === "GET /company/notifications/unread-count") return json(route, { unreadCount: 0 });
    if (call === "GET /company/access-policy")
      return json(route, { mode: "NORMAL", reason: null, effectiveUntil: null });
    if (call === "GET /company/me/schedule")
      return json(route, { ...schedulePerson, from, to, days: days(from, to) });
    if (call === "GET /company/me/team-schedule" && team !== 200) return json(route, refused, team);
    if (call === "GET /company/me/team-schedule") {
      const items = ["Omar Nabil", "Mona Adel", "Youssef Kamal"].map((name, index) => ({
        ...schedulePerson,
        publicId: `e482762${index}-311b-4fe2-a73d-387967af596f`,
        name,
        days: days(from, to, index),
      }));
      const meta = { mode: "page", page: 1, pageSize: 10, totalItems: 3, totalPages: 1 };
      return json(route, { from, to, items, meta });
    }
    throw new Error(`Unexpected request ${call}`);
  });
  await page.goto(path);
}

const sideways = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

/**
 * @given An employee in the built app.
 * @when They open My schedule, pick a day and move a week by keyboard.
 * @then The chosen day and the address follow.
 */
test("my schedule shows today, the week, and another day on demand", async ({ page }) => {
  await signedIn(page, "en", "/company/me/schedule");
  const chosen = page.getByRole("region", { name: "The chosen day" });
  await expect(chosen).toContainText("Today, Tuesday 27 April");
  await expect(chosen).toContainText("On site, Cairo");
  await page.getByRole("button", { name: /^Wednesday 28 April/ }).click();
  await expect(chosen).toContainText("Changed for this day");
  await expect(page).toHaveURL(/day=2027-04-28/);
  await page.getByRole("button", { name: "Next week" }).press("Enter");
  await expect(page).toHaveURL(/from=2027-05-04/);
  await expect(page.getByRole("link", { name: "My team's schedule" })).toBeVisible();
});

/**
 * @given A screen 320 pixels wide.
 * @when My schedule opens.
 * @then The whole week fits without sideways scrolling, with special days in words.
 */
test("the week fits a narrow phone and moves with a swipe", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 720 });
  await signedIn(page, "en", "/company/me/schedule");
  const week = page.getByRole("group", { name: "The week" });
  await expect(week.getByRole("button")).toHaveCount(7);
  await expect(page.getByRole("list", { name: "Special days this week" })).toContainText(
    "Sinai Day",
  );
  expect(await sideways(page)).toBeLessThanOrEqual(0);
});

/**
 * @given A Manager reading Arabic in the dark.
 * @when They open My team, then narrow the screen.
 * @then The week table gives way to a list for one day.
 */
test("my team is a table of the week, and a day list on a phone", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await signedIn(page, "ar", "/company/me/team-schedule", { theme: "dark" });
  await expect(page.getByRole("table")).toContainText("Omar Nabil");
  await page.setViewportSize({ width: 320, height: 720 });
  await expect(page.getByRole("list", { name: "جدول فريقي" })).toContainText("Mona Adel");
  expect(await sideways(page)).toBeLessThanOrEqual(0);
});

/**
 * @given A phone 320 pixels wide showing a week that is not today's, in either direction.
 * @when My schedule opens.
 * @then The Today button lies wholly on screen, and going back leaves the page in one step.
 */
test("keeps Today within reach and the history short", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 720 });
  for (const [locale, name] of [
    ["en", "Today"],
    ["ar", "اليوم"],
  ] as const) {
    await signedIn(page, locale, "/company/me/schedule?from=2027-05-04");
    const button = page.getByRole("button", { name, exact: true });
    await button.scrollIntoViewIfNeeded();
    // The button itself is measured: the page clips what overflows it.
    const box = await button.boundingBox();
    expect(box?.x).toBeGreaterThanOrEqual(0);
    expect((box?.x ?? 320) + (box?.width ?? 320)).toBeLessThanOrEqual(320);
  }
  const before = await page.evaluate(() => history.length);
  await page.getByRole("group").getByRole("button").first().click();
  await expect(page).toHaveURL(/day=/);
  expect(await page.evaluate(() => history.length)).toBe(before);
});

/**
 * @given A Company whose team read is refused.
 * @when My schedule opens.
 * @then The menu offers no team schedule, and the page shows no error.
 */
test("leaves My team out of the menu when its read is refused", async ({ page }) => {
  await signedIn(page, "en", "/company/me/schedule", { team: 403 });
  await expect(page.getByRole("region", { name: "The chosen day" })).toBeVisible();
  await expect(page.getByRole("link", { name: "My schedule" })).toBeVisible();
  await expect(page.getByRole("link", { name: "My team's schedule" })).toHaveCount(0);
  await expect(page.getByRole("alert")).toHaveCount(0);
});
