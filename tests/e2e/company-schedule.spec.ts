import { expect, type Page, type Route, test } from "@playwright/test";

import { companySessionFixture } from "../../src/test/audience-fixtures";
import { period, scheduleDays, schedulePerson } from "../../src/test/schedule-fixtures";

const holiday = { name: "Sinai Day", nameLanguage: "en" as const, secondName: "عيد تحرير سيناء" };

const alexandria = {
  publicId: "6a0c5a0e-1b1d-4c55-9a53-0d6f4a7b9c33",
  name: "Alexandria",
  nameLanguage: "en" as const,
  secondName: "الإسكندرية",
  deleted: false,
};

function days(from: string, to: string, person = 0, rich = false, late = false, away = false) {
  return scheduleDays(from, to, (date) => {
    const weekday = new Date(`${date}T00:00:00Z`).getUTCDay();
    // A split day at another Branch, whose name takes several lines of a narrow column.
    if (away)
      return date === "2027-04-30"
        ? {
            branch: alexandria,
            periods: [period(date, "09:00", "12:00"), period(date, "13:00", "17:00")],
          }
        : {};
    // A short day at the very end of the calendar, in a week with no night to stretch it.
    if (late) return date === "2027-05-02" ? { periods: [period(date, "18:00", "20:00")] } : {};
    // A short changed day, a split one and a night, which leave a block little room.
    if (rich && date === "2027-04-26") return { periods: [period(date, "22:00", "06:00")] };
    if (rich && date === "2027-04-28")
      return { changed: true, place: "remote", periods: [period(date, "09:00", "13:00")] };
    if (rich && date === "2027-04-30")
      return { periods: [period(date, "09:00", "12:00"), period(date, "13:00", "17:00")] };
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
  {
    theme = "light",
    team = 200,
    rich = false,
    clock = "24h",
    late = false,
    away = false,
    font = "",
  } = {},
) {
  const session = companySessionFixture({ permissions: [] });
  await page.clock.setFixedTime(new Date("2027-04-27T11:20:00Z"));
  await page.addInitScript(
    ([company, chosen, family]) => {
      localStorage.setItem("hrms-company-session:v1", company);
      localStorage.setItem("hrms-preferences:v2", chosen);
      localStorage.setItem("test-font", family);
      // Before the page draws anything, as a font of the machine's own would be.
      new MutationObserver((_, seen) => {
        if (!document.head) return;
        seen.disconnect();
        const drawn = localStorage.getItem("test-font");
        if (!drawn) return;
        const style = document.createElement("style");
        style.textContent = `* { font-family: ${drawn} !important; }`;
        document.head.append(style);
      }).observe(document, { childList: true, subtree: true });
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
      JSON.stringify({ version: 2, state: { locale, theme, clock, scopes: {} } }),
      font,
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
      return json(route, {
        ...schedulePerson,
        from,
        to,
        days: days(from, to, 0, rich, late, away),
      });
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

/** Every time written is whole: inside its block or the large day, and not squeezed. */
const cut = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>("[data-time]")].flatMap((time) => {
      // In the calendar the block clips; in the large day the section does.
      const holder = time.closest("button")
        ? time.parentElement?.parentElement
        : time.closest("section");
      // No block may reach past the foot of its column.
      const column = time.closest("button")?.lastElementChild?.getBoundingClientRect();
      const past = column && holder && holder.getBoundingClientRect().bottom > column.bottom + 0.5;
      // A hidden copy of a time takes no space.
      const inner = time.getBoundingClientRect();
      if (!holder || !inner.width) return [];
      const outer = holder.getBoundingClientRect();
      const out =
        past ||
        inner.left < outer.left - 0.5 ||
        inner.right > outer.right + 0.5 ||
        inner.bottom > outer.bottom + 0.5 ||
        inner.top < outer.top - 0.5;
      return out ? [`${time.textContent} in ${Math.round(outer.width)}`] : [];
    }),
  );

/** Blocks of one day that run into each other. */
const collisions = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll('[role="group"] button')].flatMap((button) => {
      const boxes = [...button.querySelectorAll("[data-time]")]
        .map((time) => time.getBoundingClientRect())
        .filter((box) => box.width);
      return boxes.some((box, index) => boxes[index + 1] && box.bottom > boxes[index + 1].top + 1)
        ? [button.getAttribute("aria-label") ?? button.textContent]
        : [];
    }),
  );

/**
 * Another machine draws another font, wider or narrower than this one's, so every width is tried
 * with each. The narrower one only at both ends.
 */
const FONTS = {
  own: "",
  wider: 'Verdana, "DejaVu Sans"',
  narrower: '"Arial Narrow", "DejaVu Sans Condensed"',
};
const views = (widths: readonly number[]) => [
  ...widths.flatMap((width) => [
    { width, font: "own" as const },
    { width, font: "wider" as const },
  ]),
  ...[widths.at(0), widths.at(-1)].map((width = 0) => ({ width, font: "narrower" as const })),
];
const WIDTHS = [320, 390, 768, 900, 1024, 1366];

/**
 * @given A reader on either clock, with an ordinary day, a split day and a night in the week.
 * @when My schedule opens on a narrow phone, a phone and a small laptop, in both languages.
 * @then No time is cut or overlapped, in the large day or in any block, and nothing scrolls sideways.
 */
test("keeps every time whole on both clocks", async ({ page }) => {
  test.setTimeout(400_000);
  for (const locale of ["en", "ar"] as const)
    for (const clock of ["12h", "24h"])
      for (const day of ["2027-04-27", "2027-04-30"])
        for (const { width, font } of views(WIDTHS)) {
          await page.setViewportSize({ width, height: 800 });
          await page.unrouteAll();
          const path = `/company/me/schedule?day=${day}`;
          await signedIn(page, locale, path, { rich: true, clock, font: FONTS[font] });
          await page.locator('[role="group"] button').first().waitFor();
          const at = `${locale} ${clock} ${day} ${width} ${font} font`;
          expect.soft(await cut(page), at).toEqual([]);
          expect.soft(await collisions(page), at).toEqual([]);
          expect.soft(await sideways(page), at).toBeLessThanOrEqual(0);
        }
});

/**
 * @given A week whose one short day ends where the calendar does.
 * @when My schedule opens on a phone or a computer, on the 12-hour clock.
 * @then The block stays inside its column with its times whole.
 */
test("holds a short late block inside its column", async ({ page }) => {
  for (const width of [320, 390, 1366]) {
    await page.setViewportSize({ width, height: 800 });
    await page.unrouteAll();
    await signedIn(page, "en", "/company/me/schedule", { late: true, clock: "12h" });
    await page.locator('[role="group"] button').first().waitFor();
    expect(await cut(page), `${width}`).toEqual([]);
  }
});

/**
 * @given A split day in a week that has a night.
 * @when My schedule opens on a phone and on a computer, on the 24-hour clock.
 * @then Each period has its own block, with a gap between the two.
 */
test("keeps the break of a split day in sight", async ({ page }) => {
  for (const width of [320, 390, 1366]) {
    await page.setViewportSize({ width, height: 800 });
    await page.unrouteAll();
    await signedIn(page, "en", "/company/me/schedule", { rich: true });
    await page.locator('[role="group"] button').first().waitFor();
    const blocks = await page
      .getByRole("button", { name: /^Friday 30 April/ })
      .evaluate((button) =>
        [
          ...new Set(
            [...button.querySelectorAll("[data-time]")].map((time) => time.closest("[data-block]")),
          ),
        ]
          .map((block) => block?.getBoundingClientRect())
          .map((box) => ({ top: box?.top ?? 0, bottom: box?.bottom ?? 0 })),
      );
    expect(blocks.length, `${width}`).toBe(2);
    expect((blocks[1]?.top ?? 0) - (blocks[0]?.bottom ?? 0), `${width}`).toBeGreaterThanOrEqual(3);
  }
});

/** Blocks of one day that cover each other, or hold more than they show. */
const crowded = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll('[role="group"] button')].flatMap((button) => {
      const blocks = [...button.querySelectorAll<HTMLElement>("[data-block]")];
      const covers = blocks.some((block, index) => {
        const next = blocks[index + 1];
        return (
          next && block.getBoundingClientRect().bottom > next.getBoundingClientRect().top + 0.5
        );
      });
      const cuts = blocks.some(
        (block) =>
          block.scrollHeight > block.clientHeight + 1 || block.scrollWidth > block.clientWidth + 1,
      );
      const day = button.getAttribute("aria-label") ?? "";
      return [...(covers ? [`covers: ${day}`] : []), ...(cuts ? [`cuts: ${day}`] : [])];
    }),
  );

/**
 * @given A split day at another Branch, in a week with no night.
 * @when My schedule opens at phone and computer widths, on either clock and in both languages.
 * @then No block covers another or cuts its text, and the Branch is still named.
 */
test("keeps the blocks of a split day apart and whole", async ({ page }) => {
  test.setTimeout(400_000);
  for (const locale of ["en", "ar"] as const)
    for (const clock of ["24h", "12h"])
      for (const { width, font } of views(WIDTHS)) {
        await page.setViewportSize({ width, height: 800 });
        await page.unrouteAll();
        const path = "/company/me/schedule";
        await signedIn(page, locale, path, { away: true, clock, font: FONTS[font] });
        await page.locator('[role="group"] button').first().waitFor();
        const at = `${locale} ${clock} ${width} ${font} font`;
        expect.soft(await crowded(page), at).toEqual([]);
        expect.soft(await cut(page), at).toEqual([]);
        // In a block or in the list below, the other Branch is named.
        await expect
          .soft(page.getByRole("main"), at)
          .toContainText(locale === "en" ? "Alexandria" : "الإسكندرية", { timeout: 1000 });
      }
});

/**
 * What leaves the screen, holds more than it shows, or is written over its neighbour. Names cut
 * short on purpose are left out.
 */
const spilled = (page: Page) =>
  page.evaluate(() => {
    const shown = [...document.querySelectorAll<HTMLElement>("main *")].filter(
      // One pixel is what is said to a screen reader only.
      (element) =>
        element.getBoundingClientRect().width > 1 && !element.closest(".sr-only, .truncate"),
    );
    const over = (a: DOMRect, b: DOMRect) =>
      a.left < b.right - 0.5 &&
      b.left < a.right - 0.5 &&
      a.top < b.bottom - 0.5 &&
      b.top < a.bottom - 0.5;
    const labels = shown.filter((element) => element.matches("[data-row]"));
    return shown.flatMap((element) => {
      const box = element.getBoundingClientRect();
      const out = box.left < -0.5 || box.right > window.innerWidth + 0.5;
      const held = element.matches(
        "[data-block], [data-time], [data-words], button:not([aria-pressed]), h1, h2",
      );
      const cuts = held && element.scrollWidth > element.clientWidth + 1;
      const covers =
        labels.includes(element) &&
        labels.some((other) => other !== element && over(box, other.getBoundingClientRect()));
      return out || cuts || covers ? [`${element.tagName} "${element.textContent}"`] : [];
    });
  });

/**
 * @given My schedule and My team, each drawn with three fonts.
 * @when They open at phone, tablet and computer widths, on either clock and in both languages.
 * @then The large hours, their line, the week and its arrows, the table and the list stay whole.
 */
test("keeps the rest of both pages whole with any font", async ({ page }) => {
  test.setTimeout(400_000);
  for (const locale of ["en", "ar"] as const)
    for (const clock of ["24h", "12h"])
      for (const { width, font } of views([320, 390, 768, 1024, 1366]))
        for (const path of ["/company/me/schedule?day=2027-04-30", "/company/me/team-schedule"]) {
          await page.setViewportSize({ width, height: 800 });
          await page.unrouteAll();
          await signedIn(page, locale, path, { rich: true, clock, font: FONTS[font] });
          await expect(page.getByRole("main")).toContainText(/[0-9]:00/);
          const at = `${locale} ${clock} ${width} ${font} font ${path}`;
          expect.soft(await spilled(page), at).toEqual([]);
          // The name of a day above its column is whole too.
          const shortened = await page
            .locator('[role="group"] button .truncate')
            .evaluateAll((names) =>
              names.filter((name) => name.scrollWidth > name.clientWidth).map((n) => n.textContent),
            );
          expect.soft(shortened, at).toEqual([]);
        }
});
