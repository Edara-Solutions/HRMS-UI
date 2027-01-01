import { expect, type Page, type Route, test } from "@playwright/test";

import { companySessionFixture } from "../../src/test/audience-fixtures";
import { clash, clashProblem } from "../../src/test/clash-fixtures";
import { period, scheduleDays, schedulePerson } from "../../src/test/schedule-fixtures";

const holiday = { name: "Sinai Day", nameLanguage: "en" as const, secondName: "عيد تحرير سيناء" };

const alexandria = {
  publicId: "6a0c5a0e-1b1d-4c55-9a53-0d6f4a7b9c33",
  name: "Alexandria",
  nameLanguage: "en" as const,
  secondName: "الإسكندرية",
  deleted: false,
};

function days(
  from: string,
  to: string,
  person = 0,
  rich = false,
  late: boolean | "split" = false,
  away = false,
  joined = false,
) {
  return scheduleDays(from, to, (date) => {
    const weekday = new Date(`${date}T00:00:00Z`).getUTCDay();
    // Today begins a band of several days: days off for the first person, work for the others.
    if (joined) return person === 0 && date <= "2027-04-30" ? { kind: "day-off" } : {};
    // A split day at another Branch, whose name takes several lines of a narrow column.
    if (away)
      return date === "2027-04-30"
        ? {
            branch: alexandria,
            periods: [period(date, "09:00", "12:00"), period(date, "13:00", "17:00")],
          }
        : {};
    // A short day at the very end of the calendar, in a week with no night to stretch it.
    if (late) {
      const first = late === "split" ? [period(date, "15:00", "17:00")] : [];
      return date === "2027-05-02" ? { periods: [...first, period(date, "18:00", "20:00")] } : {};
    }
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

interface Options {
  theme?: string;
  team?: number;
  rich?: boolean;
  clock?: string;
  late?: boolean | "split";
  away?: boolean;
  permissions?: string[];
  joined?: boolean;
  /** A changed day that can be undone, and a preview that names three clashes. */
  longest?: boolean;
}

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
    permissions = [],
    joined = false,
    longest = false,
  }: Options = {},
) {
  const session = companySessionFixture({ permissions });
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
      JSON.stringify({ version: 2, state: { locale, theme, clock, scopes: {} } }),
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
        days: days(from, to, 0, rich, late, away, joined),
      });
    if (call === "GET /company/me/team-schedule" && team !== 200) return json(route, refused, team);
    if (call === "GET /company/me/team-schedule") {
      const items = ["Omar Nabil", "Mona Adel", "Youssef Kamal"].map((name, index) => ({
        ...schedulePerson,
        publicId: `e482762${index}-311b-4fe2-a73d-387967af596f`,
        name,
        days: days(from, to, index, false, false, false, joined),
      }));
      const meta = { mode: "page", page: 1, pageSize: 10, totalItems: 3, totalPages: 1 };
      return json(route, { from, to, items, meta });
    }
    if (call === "GET /company/branches") return json(route, { items: [] });
    if (call === "GET /company/departments") return json(route, { items: [] });
    if (call === "GET /company/shifts") return json(route, { items: [] });
    if (call === "GET /company/employee-schedules") {
      const items = ["Omar Nabil", "Mona Adel", "Youssef Kamal"].map((name, index) => ({
        ...schedulePerson,
        publicId: `e482762${index}-311b-4fe2-a73d-387967af596f`,
        name,
        days: days(from, to, index, false, false, false, joined).map((day) =>
          longest && day.changed
            ? {
                ...day,
                records: {
                  dayChangePublicId: "5b1c5a0e-1b1d-4c55-9a53-0d6f4a7b9c44",
                  assignmentPublicId: null,
                  hoursPublicId: null,
                  holidayPublicIds: [],
                },
              }
            : day,
        ),
        noSchedule: false,
        endsSoon: false,
      }));
      const meta = { mode: "page", page: 1, pageSize: 10, totalItems: 3, totalPages: 1 };
      return json(route, { from, to, items, meta, counts: { noSchedule: 1, endsSoon: 2 } });
    }
    if (call.endsWith("/day-changes/preview") && longest)
      return json(
        route,
        {
          ...refused,
          title: "Unprocessable",
          status: 422,
          ...clashProblem(["/body/periods"], 3),
          clashes: [clash(), clash("earlier"), clash("both")],
        },
        422,
      );
    if (call.endsWith("/day-changes/preview")) {
      // The answer is for the day and the change that were asked about.
      const { date, ...asked } = route.request().postDataJSON();
      const person = Number(/e482762(\d)/.exec(call)?.[1] ?? 0);
      const [day] = days(date, date, person);
      const periods = day?.periods.map(({ start, end }) => ({ start, end })) ?? [];
      const normal = periods.length ? { kind: day?.place ?? "onsite", periods } : { kind: "off" };
      return json(route, {
        before: { source: "SHIFT", day: normal },
        after: { source: "DAY_CHANGE", day: asked },
        replacedPublicId: null,
        notified: { employee: true, manager: false },
      });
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
        time.scrollWidth > time.clientWidth + 1 ||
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
type Font = keyof typeof FONTS;

/** Draws the loaded page at another width and with another font, and lets it measure again. */
async function redraw(
  page: Page,
  { width, height = 800, font }: { width: number; height?: number; font: Font },
) {
  await page.setViewportSize({ width, height });
  await page.evaluate((family) => {
    const style = document.getElementById("test-font") ?? document.createElement("style");
    style.id = "test-font";
    style.textContent = family ? `* { font-family: ${family} !important; }` : "";
    document.head.append(style);
  }, FONTS[font]);
  await page.evaluate(
    () =>
      new Promise((done) =>
        setTimeout(() => requestAnimationFrame(() => requestAnimationFrame(done)), 30),
      ),
  );
}

/** Each project reads its own language. */
const languageOf = (project: string) => (project === "chromium-rtl" ? "ar" : "en");

/** The size of the calendar's times, where half a pixel more would still have fitted. */
const smallForNothing = (page: Page) =>
  page.evaluate(() => {
    const calendar = document.querySelector<HTMLElement>('[role="group"]')?.parentElement;
    const time = calendar?.querySelector("[data-time]");
    if (!calendar || !time) return "no times";
    const size = Number.parseFloat(getComputedStyle(time).fontSize);
    // On a computer, a phone and the narrowest phone.
    const full = window.innerWidth >= 768 ? 14 : window.innerWidth >= 360 ? 12 : 11;
    if (size >= full) return null;
    const set = calendar.style.getPropertyValue("--time");
    calendar.style.setProperty("--time", `${size + 0.5}px`);
    const over = [...calendar.querySelectorAll("[data-time]")].some(
      (each) => each.scrollWidth > each.clientWidth,
    );
    calendar.style.setProperty("--time", set);
    return over ? null : `${size} of ${full}`;
  });

/**
 * @given A reader on either clock, with an ordinary day, a split day and a night in the week.
 * @when My schedule, in the project's language, is redrawn from a narrow phone to a laptop in three fonts.
 * @then No time is cut or overlapped, nothing scrolls sideways, and times are smaller only to fit.
 */
test("keeps every time whole on both clocks", async ({ page }, info) => {
  // Redraws one page many times over, on machines slower than the one it was written on.
  test.setTimeout(120_000);
  const locale = languageOf(info.project.name);
  for (const clock of ["12h", "24h"]) {
    await page.unrouteAll();
    await signedIn(page, locale, "/company/me/schedule", { rich: true, clock });
    const days = page.locator('[role="group"] button');
    // Today, and the split day.
    for (const day of [0, 3]) {
      await days.nth(day).click();
      for (const view of views(WIDTHS)) {
        await redraw(page, view);
        const at = `${clock} day ${day} ${view.width} ${view.font} font`;
        expect.soft(await cut(page), at).toEqual([]);
        expect.soft(await collisions(page), at).toEqual([]);
        expect.soft(await sideways(page), at).toBeLessThanOrEqual(0);
        expect.soft(await smallForNothing(page), at).toBeNull();
      }
    }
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
 * @given A week whose one split day ends where the calendar does.
 * @when My schedule is redrawn on a phone and on a computer, on either clock, with three fonts.
 * @then Both periods stay inside the column, whole, and neither block covers the other.
 */
test("holds a late split day inside its column", async ({ page }) => {
  for (const clock of ["24h", "12h"]) {
    await page.unrouteAll();
    await signedIn(page, "en", "/company/me/schedule", { late: "split", clock });
    const sunday = page.getByRole("button", { name: /^Sunday 2 May/ });
    await sunday.waitFor();
    for (const view of views([320, 390, 1366])) {
      await redraw(page, view);
      const at = `${clock} ${view.width} ${view.font} font`;
      await expect(sunday.locator("[data-time]"), at).toHaveCount(4);
      expect.soft(await cut(page), at).toEqual([]);
      expect.soft(await crowded(page), at).toEqual([]);
      const past = await sunday.evaluate((button) => {
        const column = button.querySelector("[data-column]");
        const foot = column?.getBoundingClientRect().bottom ?? 0;
        return [...button.querySelectorAll("[data-block]")].filter(
          (block) => block.getBoundingClientRect().bottom > foot + 0.5,
        ).length;
      });
      expect.soft(past, at).toBe(0);
    }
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

/** Whether the text is there to be seen, and not only read out. */
const seen = (page: Page, text: string) =>
  page.evaluate(
    (word) =>
      [...document.querySelectorAll("main *")].some(
        (element) =>
          [...element.childNodes].some(
            (node) => node.nodeType === Node.TEXT_NODE && node.textContent?.includes(word),
          ) &&
          !element.closest(".sr-only") &&
          element.getBoundingClientRect().width > 1 &&
          element.checkVisibility(),
      ),
    text,
  );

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
 * @when My schedule, in the project's language, is redrawn at phone and computer widths on either clock.
 * @then No block covers another or cuts its text, and the Branch is still named in sight.
 */
test("keeps the blocks of a split day apart and whole", async ({ page }, info) => {
  // Redraws one page many times over, on machines slower than the one it was written on.
  test.setTimeout(120_000);
  const locale = languageOf(info.project.name);
  for (const clock of ["24h", "12h"]) {
    await page.unrouteAll();
    await signedIn(page, locale, "/company/me/schedule", { away: true, clock });
    await page.locator('[role="group"] button').first().waitFor();
    for (const view of views(WIDTHS)) {
      await redraw(page, view);
      const at = `${clock} ${view.width} ${view.font} font`;
      expect.soft(await crowded(page), at).toEqual([]);
      expect.soft(await cut(page), at).toEqual([]);
      // In a block or in the list below, the other Branch is named.
      const branch = locale === "en" ? "Alexandria" : "الإسكندرية";
      expect.soft(await seen(page, branch), at).toBe(true);
    }
  }
});

/** Words broken between two lines, in a column too narrow for them. */
const broken = (page: Page) =>
  page.evaluate(() => {
    const found: string[] = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const held = node.parentElement;
      if (!held?.closest("main, aside") || held.closest(".sr-only, .truncate")) continue;
      for (const { 0: word, index } of (node.textContent ?? "").matchAll(/\p{L}+/gu)) {
        const range = document.createRange();
        range.setStart(node, index);
        range.setEnd(node, index + word.length);
        const lines = new Set([...range.getClientRects()].map((box) => Math.round(box.top)));
        if (lines.size > 1) found.push(word);
      }
    }
    return found;
  });

/** Names of days above their columns that are cut short, by however little. */
const shortened = (page: Page) =>
  page.locator('[role="group"] button .truncate').evaluateAll((names) =>
    names.flatMap((name) => {
      const text = document.createRange();
      text.selectNodeContents(name);
      const over = text.getBoundingClientRect().width - name.getBoundingClientRect().width;
      return over > 0.5 ? [name.textContent] : [];
    }),
  );

/**
 * What leaves the screen, holds more than it shows, or is written over its neighbour. Names cut
 * short on purpose are left out.
 */
const spilled = (page: Page) =>
  page.evaluate(() => {
    const shown = [...document.querySelectorAll<HTMLElement>("main *, aside *")].filter(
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
        "[data-block], [data-time], [data-words], [data-day], input, label, h1, h2, button:not([aria-pressed])",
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
 * @when They are redrawn in the project's language from a phone to a computer, on either clock.
 * @then The large hours, their line, the week, its arrows and day names, the table and the list stay
 * whole.
 */
test("keeps the rest of both pages whole with any font", async ({ page }, info) => {
  // Redraws one page many times over, on machines slower than the one it was written on.
  test.setTimeout(120_000);
  const locale = languageOf(info.project.name);
  for (const clock of ["24h", "12h"])
    for (const path of ["/company/me/schedule?day=2027-04-30", "/company/me/team-schedule"]) {
      await page.unrouteAll();
      await signedIn(page, locale, path, { rich: true, clock });
      await expect(page.getByRole("main")).toContainText(/[0-9]:00/);
      for (const view of views(WIDTHS)) {
        await redraw(page, view);
        const at = `${clock} ${view.width} ${view.font} font ${path}`;
        expect.soft(await spilled(page), at).toEqual([]);
        // The name of a day above its column is whole too.
        expect.soft(await shortened(page), at).toEqual([]);
      }
    }
});

/**
 * @given A week with a night, read on a phone or a small screen on the 12-hour clock.
 * @when My schedule is drawn with letters set so close that no line wraps in any font, and then with
 * three fonts.
 * @then Today says where it is worked: in its block where nothing wraps, and in the block or in the
 * large day above with any font.
 */
test("keeps the place on an ordinary day beside a night", async ({ page }) => {
  await signedIn(page, "en", "/company/me/schedule", { rich: true, clock: "12h" });
  const today = page.getByRole("button", { name: /^Tuesday 27 April/ });
  await today.waitFor();
  const large = page.locator("section:has(> p[aria-live])").getByText("On site");
  const block = today.locator("[data-block]").getByText("On site");
  // Every machine draws this alike, which none does with a font of its own. It is set before the
  // width, so that the calendar measures with it.
  const close = await page.addStyleTag({ content: "* { letter-spacing: -0.2em !important; }" });
  for (const width of [390, 900]) {
    await redraw(page, { width, font: "own" });
    await expect(block, `${width} close letters`).toBeVisible();
    expect(await cut(page), `${width}`).toEqual([]);
    expect(await crowded(page), `${width}`).toEqual([]);
  }
  await close.evaluate((style) => style.parentNode?.removeChild(style));
  for (const view of views([390, 900])) {
    await redraw(page, view);
    const at = `${view.width} ${view.font} font`;
    await expect(block.or(large).filter({ visible: true }).first(), at).toBeVisible();
    expect(await cut(page), at).toEqual([]);
    expect(await crowded(page), at).toEqual([]);
  }
});

const hr = [
  "employee-schedules:read",
  "company-shifts:assign",
  "company-branches:read",
  "company-departments:read",
];

/**
 * @given HR on a computer and on a phone, in both languages.
 * @when They open Employee schedules and press one person's day.
 * @then The form opens beside the week or over the page, says who is told, and nothing is wider.
 */
test("HR changes one day from the week", async ({ page }) => {
  for (const [locale, width, off, name] of [
    ["en", 1366, "Off", /^Mona Adel, Tuesday 27 April/],
    ["ar", 320, null, /^Mona Adel/],
  ] as const) {
    await page.setViewportSize({ width, height: 800 });
    await page.unrouteAll();
    await signedIn(page, locale, "/company/employee-schedules", { permissions: hr, theme: "dark" });
    await page.getByRole("button", { name }).filter({ visible: true }).first().click();
    const form = page.getByRole("complementary", { name: /Mona Adel/ });
    await expect(form.getByRole("radio")).toHaveCount(3);
    await form.getByRole("radio").nth(2).check();
    if (off) await expect(form).toContainText("Mona Adel will be notified in the portal.");
    expect(await sideways(page)).toBeLessThanOrEqual(0);
    await page.keyboard.press("Escape");
  }
});

const week = "/company/employee-schedules";

/** The parts of the form that are off the screen, or under something else. */
const hidden = (page: Page) =>
  page.evaluate(
    (saveNames) => {
      const form = document.querySelector("aside:has(h2)");
      if (!form) return ["no form"];
      const header = document.querySelector("main")?.getBoundingClientRect().top ?? 0;
      const box = form.getBoundingClientRect();
      const out: string[] = [];
      if (box.top < header - 0.5) out.push(`starts at ${box.top}, under the header`);
      if (box.bottom > window.innerHeight + 0.5) out.push(`ends at ${box.bottom}`);
      if (box.left < -0.5 || box.right > window.innerWidth + 0.5) out.push("wider than the window");
      const save = [...form.querySelectorAll("button")].find((button) =>
        saveNames.includes(button.textContent ?? ""),
      );
      const parts = {
        title: form.querySelector("h2"),
        close: form.querySelector("h2 ~ button"),
        save,
      };
      for (const [name, part] of Object.entries(parts)) {
        const at = part?.getBoundingClientRect();
        const on = at && document.elementFromPoint(at.x + at.width / 2, at.y + at.height / 2);
        // A button that cannot be pressed lets the pointer through to what holds it.
        if (!part || !on || !(part === on || part.contains(on) || on === part.parentElement))
          out.push(`out of sight: ${name}`);
      }
      return out;
    },
    ["Save", "حفظ"],
  );

/** Opens the form of Youssef Kamal's `date` and gives it two periods. */
async function longForm(page: Page, date: string, locale: "en" | "ar") {
  await page.locator(`[data-day$="${date}"]`).filter({ visible: true }).last().click();
  const form = page.getByRole("complementary", { name: /Youssef Kamal/ });
  await form.locator('input[type="radio"]').nth(1).check();
  await form
    .getByRole("button", { name: locale === "en" ? "Second period" : "فترة ثانية" })
    .click();
  await expect(form.getByRole("alert")).toBeVisible();
  return form;
}

/**
 * @given A changed day, and on a computer the week's last day too, given two periods that clash
 * three times and drawn with three fonts.
 * @when Its form is opened in windows wide, narrow, tall and low, and scrolled to its end.
 * @then The form stays between the header and the bottom, with its title, Close and Save in sight.
 */
test("keeps the day form and Save inside the window", async ({ page }, info) => {
  // Opens the form once for each window, font and day.
  test.setTimeout(240_000);
  const locale = languageOf(info.project.name);
  for (const [width, height] of [
    [1366, 860],
    [1366, 520],
    [1024, 768],
    [1024, 500],
    [768, 500],
    [390, 844],
    [390, 520],
    [320, 560],
  ] as const)
    for (const font of ["own", "wider", "narrower"] as const)
      // The last day is at the far edge of the table, where the form has least room beside it.
      for (const date of width >= 1024 ? ["2027-04-28", "2027-05-03"] : ["2027-04-28"]) {
        await page.unrouteAll();
        await page.setViewportSize({ width, height });
        await signedIn(page, locale, `${week}?day=${date}`, { permissions: hr, longest: true });
        await page.locator("[data-day]").filter({ visible: true }).first().waitFor();
        await redraw(page, { width, height, font });
        await longForm(page, date, locale);
        const at = `${width}x${height} ${font} font ${date}`;
        await expect.poll(() => hidden(page), at).toEqual([]);
        // Whatever scrolls, the form or the page under it.
        for (const end of [10_000, 0]) {
          await page.evaluate((top) => {
            for (const each of document.querySelectorAll("aside:has(h2), main"))
              each.scrollTop = top;
          }, end);
          await expect.poll(() => hidden(page), `${at} scrolled to ${end}`).toEqual([]);
        }
      }
});

/** What has the focus, if any of it is off the screen or under something else. */
const unseen = (page: Page) =>
  page.evaluate(() => {
    const focused = document.activeElement;
    if (!focused?.closest("aside:has(h2)")) return "outside";
    const at = focused.getBoundingClientRect();
    const whole = [at.top + 1.5, at.bottom - 1.5].every((y) => {
      const on = document.elementFromPoint(at.x + at.width / 2, y);
      return on === focused || focused.contains(on);
    });
    const name = focused.getAttribute("aria-label") ?? focused.getAttribute("type");
    return whole ? "" : `${focused.tagName} ${name} "${focused.textContent}" at ${at.top}`;
  });

/**
 * Scrolls the form so that the field or button after or before the focused one lies under the title
 * or under the bar with Save, for each one that can. Says whether the `index`th could.
 */
const hide = (page: Page, index: number, under: "title" | "save") =>
  page.evaluate(
    ([at, bar]) => {
      const panel = document.querySelector("aside:has(h2)");
      if (!panel) return false;
      const stops = [
        ...panel.querySelectorAll<HTMLElement>("button:not([disabled]), input, a[href]"),
      ];
      const title = panel.querySelector('[data-bar="top"]');
      const save = panel.querySelector('[data-bar="bottom"]');
      const target = stops[at];
      // The one the key is pressed on, on the side the key comes from.
      const from = stops[bar === "title" ? at + 1 : at - 1];
      if (!target || !from || title?.contains(target) || save?.contains(target)) return false;
      const box = target.getBoundingClientRect();
      const edge = (bar === "title" ? panel : save)?.getBoundingClientRect().top ?? 0;
      const wanted = panel.scrollTop + box.top - edge - 4;
      if (wanted < 0 || wanted > panel.scrollHeight - panel.clientHeight) return false;
      from.focus({ preventScroll: true });
      panel.scrollTop = wanted;
      return true;
    },
    [index, under] as const,
  );

/**
 * @given The longest day form, in low windows on a computer and on a phone, with a wider font.
 * @when A field lies under the title or under the bar with Save, and Tab or Shift and Tab reach it.
 * @then It is wholly in sight.
 */
test("keeps what has the focus in sight in a low window", async ({ page }, info) => {
  // Opens the form once for each window.
  test.setTimeout(120_000);
  const locale = languageOf(info.project.name);
  const tried = { title: 0, save: 0 };
  for (const [width, height] of [
    [1366, 520],
    [1366, 320],
    [390, 520],
    [390, 320],
  ] as const) {
    await page.unrouteAll();
    await page.setViewportSize({ width, height });
    await signedIn(page, locale, `${week}?day=2027-04-28`, { permissions: hr, longest: true });
    await page.locator("[data-day]").filter({ visible: true }).first().waitFor();
    await redraw(page, { width, height, font: "wider" });
    await longForm(page, "2027-04-28", locale);
    for (const [under, key] of [
      ["title", "Shift+Tab"],
      ["save", "Tab"],
    ] as const)
      for (let index = 0; index < 14; index += 1) {
        if (!(await hide(page, index, under))) continue;
        tried[under] += 1;
        await page.keyboard.press(key);
        expect.soft(await unseen(page), `${width}x${height} ${key} to ${index}`).toBe("");
      }
  }
  expect(Math.min(tried.title, tried.save), JSON.stringify(tried)).toBeGreaterThan(0);
});

/**
 * @given A phone.
 * @when A day is made a day off.
 * @then The form is a sheet at the bottom, as high as what it says, with the week still behind it.
 */
test("opens the day form as a sheet on a phone", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signedIn(page, "en", week, { permissions: hr });
  await page.locator("[data-day]").filter({ visible: true }).first().click();
  const form = page.getByRole("complementary", { name: /Omar Nabil/ });
  await form.getByRole("radio", { name: "Off" }).check();
  await expect(form).toContainText("→ Off");
  await expect
    .poll(async () => {
      const box = await form.boundingBox();
      return box ? [box.y > 200, Math.round(box.y + box.height), box.width] : null;
    })
    .toEqual([true, 844, 390]);
});

/**
 * @given A computer.
 * @when Employee schedules opens.
 * @then The search, the filters and the two counts share one row.
 */
test("keeps the filters and the counts on one row", async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 860 });
  for (const locale of ["en", "ar"] as const) {
    await page.unrouteAll();
    await signedIn(page, locale, week, { permissions: hr });
    await page.locator("table").waitFor();
    const rows = await page
      .locator('main input[type="search"], main [role="combobox"], main [aria-pressed], main ul li')
      .evaluateAll((items) =>
        items
          .filter((item) => !item.closest("table"))
          .map((item) => item.getBoundingClientRect())
          .filter((box) => box.height > 0)
          .map((box) => Math.round((box.top + box.bottom) / 2 / 20)),
      );
    expect(Math.max(...rows) - Math.min(...rows), `${locale} ${rows}`).toBeLessThanOrEqual(1);
  }
});

/**
 * @given HR's week, as a table or as one day's list, drawn with three fonts.
 * @when Employee schedules, in the project's language, is redrawn from a phone to a computer, first
 * alone and then with a day's form given two periods.
 * @then The table, the list and the form keep everything whole and on the screen.
 */
test("keeps HR's week and day form whole with any font", async ({ page }, info) => {
  // Redraws one page many times over, on machines slower than the one it was written on.
  test.setTimeout(120_000);
  const locale = languageOf(info.project.name);
  await page.setViewportSize({ width: 1366, height: 800 });
  await signedIn(page, locale, week, { permissions: hr, clock: "12h" });
  const day = page.locator("[data-day]").filter({ visible: true }).first();
  await day.waitFor();
  const whole = async (at: string) => {
    expect.soft(await spilled(page), at).toEqual([]);
    expect.soft(await shortened(page), at).toEqual([]);
    expect.soft(await broken(page), at).toEqual([]);
    // Nothing reaches into the margin of the page.
    const past = await page.locator("main > div").evaluate((content) => {
      const box = content.getBoundingClientRect();
      const { paddingLeft, paddingRight } = getComputedStyle(content);
      return [...content.querySelectorAll("button, input, table")]
        .filter((element) => {
          const at = element.getBoundingClientRect();
          return (
            at.width > 1 &&
            !element.closest("aside") &&
            (at.left < box.left + Number.parseFloat(paddingLeft) - 0.5 ||
              at.right > box.right - Number.parseFloat(paddingRight) + 0.5)
          );
        })
        .map((element) => element.textContent);
    });
    expect.soft(past, at).toEqual([]);
    expect.soft(await sideways(page), at).toBeLessThanOrEqual(0);
  };
  const widths = [320, 390, 768, 1024, 1366];
  for (const view of views(widths)) {
    await redraw(page, view);
    await whole(`${view.width} ${view.font} font`);
  }
  await redraw(page, { width: 1366, font: "own" });
  await day.click();
  const form = page.getByRole("complementary", { name: /Omar Nabil/ });
  await form.locator('input[type="radio"]').nth(1).check();
  await form
    .getByRole("button", { name: locale === "en" ? "Second period" : "فترة ثانية" })
    .click();
  await expect(form).toContainText(/[→←]/);
  for (const view of views(widths)) {
    await redraw(page, view);
    await whole(`${view.width} ${view.font} font, form`);
    const box = await form.boundingBox();
    const at = `${view.width} ${view.font} font, form`;
    expect.soft(box?.x ?? -1, at).toBeGreaterThanOrEqual(0);
    expect.soft((box?.x ?? 0) + (box?.width ?? 0), at).toBeLessThanOrEqual(view.width + 0.5);
  }
});

/**
 * Whether each day of each row is painted as today is, looking at the pixels above the bands: the
 * middle of every column, and both sides of each edge of today's.
 */
async function tinted(page: Page) {
  const shot = (await page.screenshot()).toString("base64");
  return page.evaluate(async (data) => {
    const image = new Image();
    image.src = `data:image/png;base64,${data}`;
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = image.width;
    canvas.height = image.height;
    const drawn = canvas.getContext("2d");
    drawn?.drawImage(image, 0, 0);
    const pixel = (x: number, y: number) => drawn?.getImageData(x, y, 1, 1).data.join() ?? "";
    const [, ...heads] = [...document.querySelectorAll("thead th")].map((head) =>
      head.getBoundingClientRect(),
    );
    const [today, next] = heads;
    if (!today || !next) return ["no days"];
    const plain = pixel(next.left + next.width / 2, next.top + 2);
    const inward = today.left < next.left ? 1 : -1;
    const inner = inward > 0 ? today.right : today.left;
    const points = [
      ...heads.map((head, day) => ({ x: head.left + head.width / 2, tint: day === 0 })),
      { x: inner - 3 * inward, tint: true },
      { x: inner + 3 * inward, tint: false },
    ];
    return [...document.querySelectorAll("thead tr, tbody tr")].flatMap((row, line) => {
      const y = row.getBoundingClientRect().top + 3;
      return points.flatMap(({ x, tint }) =>
        (pixel(x, y) !== plain) === tint ? [] : [`row ${line} at ${Math.round(x)}`],
      );
    });
  }, shot);
}

/**
 * @given Both week tables, where today begins a band of several days.
 * @when Each opens in the project's language, light and dark.
 * @then Only today's own column is tinted, from its head to the last row.
 */
test("tints today's column alone under a band of days", async ({ page }, info) => {
  // Loads and looks at each table in each theme.
  test.setTimeout(120_000);
  const locale = languageOf(info.project.name);
  await page.setViewportSize({ width: 1366, height: 800 });
  for (const path of [week, "/company/me/team-schedule"])
    for (const theme of ["light", "dark"]) {
      await page.unrouteAll();
      await signedIn(page, locale, path, { permissions: hr, theme, joined: true });
      await expect(page.locator("tbody tr")).toHaveCount(3);
      expect(await tinted(page), `${theme} ${path}`).toEqual([]);
    }
});

/**
 * @given My schedule on the narrowest phone, where the week reaches the edges of the page.
 * @when The first and the last day take the focus from the keyboard.
 * @then Each focus ring is drawn whole, inside the page.
 */
test("keeps the focus ring of an outer day whole", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await signedIn(page, "en", "/company/me/schedule");
  const days = page.locator('[role="group"] button');
  await days.first().waitFor();
  for (const day of [days.first(), days.last()]) {
    await day.focus();
    await page.keyboard.press("Shift");
    const ring = await day.evaluate((button) => {
      const box = button.getBoundingClientRect();
      const style = getComputedStyle(button);
      const reach = parseFloat(style.outlineOffset) + parseFloat(style.outlineWidth);
      const page = button.closest("main")?.getBoundingClientRect();
      return {
        style: style.outlineStyle,
        left: box.left - reach - (page?.left ?? 0),
        at: `${box.left} ${box.right} in ${page?.left} ${page?.right} reach ${reach}`,
        right: (page?.right ?? 0) - box.right - reach,
      };
    });
    expect(ring.style).toBe("solid");
    expect(ring.left, ring.at).toBeGreaterThanOrEqual(0);
    expect(ring.right).toBeGreaterThanOrEqual(0);
  }
});
