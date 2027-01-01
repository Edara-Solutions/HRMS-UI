import { expect, type Page, type Route, test } from "@playwright/test";

import { companySessionFixture } from "../../src/test/audience-fixtures";
import { noTeam } from "../../src/test/schedule-fixtures";

const eid = {
  publicId: "a0d67fb0-9562-4d94-a6d4-dce8e3ac17b6",
  name: "Eid al-Adha",
  nameLanguage: "en",
  secondName: "عيد الأضحى",
  startsOn: "2027-05-16",
  endsOn: "2027-05-19",
  wholeCompany: true,
  branches: [],
  cancelled: false,
  canChange: true,
  canCancel: true,
};
const branch = {
  publicId: "c0d67fb0-9562-4d94-a6d4-dce8e3ac17b6",
  name: "Alexandria",
  nameLanguage: "en",
  secondName: "الإسكندرية",
  deleted: false,
};
const stored = [
  eid,
  {
    ...eid,
    publicId: "b0d67fb0-9562-4d94-a6d4-dce8e3ac17b6",
    name: "Alexandria day",
    secondName: null,
    startsOn: "2027-07-26",
    endsOn: "2027-07-26",
    wholeCompany: false,
    branches: [branch],
  },
  {
    ...eid,
    publicId: "d0d67fb0-9562-4d94-a6d4-dce8e3ac17b6",
    name: "Coptic Christmas",
    secondName: "عيد الميلاد المجيد",
    startsOn: "2027-01-07",
    endsOn: "2027-01-07",
    canChange: false,
    canCancel: false,
  },
];

/** Every request the page makes is answered here; any other one fails the test. */
async function signedIn(
  page: Page,
  locale: "en" | "ar",
  path = "/company/holidays",
  { permissions = [] as string[], items = stored as readonly object[] } = {},
) {
  const sent: unknown[] = [];
  const session = companySessionFixture({
    permissions: [
      "company-access-policies:read",
      "company-holidays:read",
      "company-holidays:create",
      "company-holidays:update",
      "company-holidays:delete",
      "company-branches:read",
      ...permissions,
    ],
  });
  await page.clock.setFixedTime(new Date("2027-04-20T09:00:00Z"));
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
      JSON.stringify({ version: 2, state: { locale, theme: "light", scopes: {} } }),
    ],
  );
  const json = (route: Route, body: unknown, status = 200) =>
    route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
  await page.route("**/api/v1/**", async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname.replace("/api/v1", "");
    const call = `${request.method()} ${path}`;
    if (call === "GET /company/me") return json(route, session.user);
    if (call === "GET /company/notifications")
      return json(route, { items: [], nextCursor: null, hasMore: false });
    if (call === "GET /company/me/team-schedule") return json(route, noTeam);
    if (call === "GET /company/notifications/unread-count") return json(route, { unreadCount: 0 });
    if (call === "GET /company/access-policy")
      return json(route, { mode: "NORMAL", reason: null, effectiveUntil: null });
    if (call === "GET /company/holidays") {
      const year = new URL(request.url()).searchParams.get("from")!.slice(0, 4);
      const held = items as typeof stored;
      return json(route, { items: held.filter((holiday) => holiday.startsOn.startsWith(year)) });
    }
    if (call === "POST /company/holidays/bulk/preview")
      return json(route, { added: 3, alreadyThere: 0, notified: 248 });
    if (call === "POST /company/holidays/bulk") {
      sent.push(request.postDataJSON());
      return json(route, { added: 3, alreadyThere: 0, items: [] });
    }
    if (call === "GET /company/branches") {
      const { deleted: _, ...item } = branch;
      const at = "2026-09-20T09:00:00.000Z";
      return json(route, { items: [{ ...item, createdAt: at, updatedAt: at }] });
    }
    if (call === "POST /company/holidays/corrections/preview")
      return json(route, { notified: { employees: 3, managers: 1 } });
    if (call === "POST /company/holidays/corrections") {
      sent.push(request.postDataJSON());
      return json(route, eid);
    }
    if (request.method() === "POST" && path.endsWith("/preview"))
      return json(route, { notified: 248 });
    if (call === "POST /company/holidays") {
      sent.push(request.postDataJSON());
      return json(route, eid, 201);
    }
    if (call === `PUT /company/holidays/${eid.publicId}`) {
      sent.push(request.postDataJSON());
      return json(route, eid);
    }
    throw new Error(`Unexpected request ${call}`);
  });
  await page.goto(path);
  await expect(page.locator('[data-date$="-05-16"]')).toBeVisible();
  return sent;
}

const day = (page: Page, date: string) => page.locator(`[data-date="${date}"]`);

async function drag(page: Page, from: string, to: string) {
  await day(page, from).hover();
  await page.mouse.down();
  await day(page, to).hover();
}

const words = {
  en: {
    name: "Name",
    add: "Add holiday",
    open: "Add holiday",
    change: "Save changes",
    nextMonth: "Next month",
    apply: "Apply date",
    move: "Save new dates",
    saved: "Saved",
    who: "248 people",
  },
  ar: {
    name: "الاسم",
    add: "إضافة العطلة",
    open: "إضافة عطلة",
    change: "حفظ التغييرات",
    nextMonth: "الشهر التالي",
    apply: "تطبيق التاريخ",
    move: "حفظ الموعد الجديد",
    saved: "تم الحفظ",
    who: "248 شخص",
  },
};

/**
 * @given A year with Holidays, in either reading direction.
 * @when Days are dragged across and saved, then a band is dragged a week on and saved.
 * @then Each whole Holiday is sent once and opening the form moves nothing.
 */
test("adds by dragging across days and moves by dragging a band", async ({ page }, info) => {
  const locale = info.project.name.endsWith("rtl") ? "ar" : "en";
  const text = words[locale];
  const sent = await signedIn(page, locale);
  const form = page.getByRole("form");

  // Measured from another day, so that scrolling does not count.
  const place = () =>
    day(page, "2027-09-06").evaluate((cell) => {
      const box = cell.getBoundingClientRect();
      const first = document.querySelector('[data-date="2027-01-01"]')!.getBoundingClientRect();
      return [box.x, box.y - first.y, box.width];
    });
  const before = await place();
  await drag(page, "2027-09-06", "2027-09-09");
  await page.mouse.up();
  await expect(form).toBeVisible();
  // Opening the form moves nothing on the calendar.
  expect(await place()).toEqual(before);
  await form.getByLabel(text.name, { exact: true }).fill("Retreat");
  await expect(form.getByText(text.who)).toBeVisible();
  await form.getByRole("button", { name: text.add }).click();
  await expect(page.getByRole("status").filter({ hasText: text.saved })).toBeVisible();

  await drag(page, "2027-05-17", "2027-05-24");
  await page.mouse.up();
  await expect(day(page, "2027-05-23")).toHaveAttribute("data-band", "all");
  await form.getByRole("button", { name: text.move }).click();
  await expect(page.getByRole("status").filter({ hasText: text.saved })).toBeVisible();

  expect(sent).toEqual([
    {
      name: "Retreat",
      secondName: null,
      startsOn: "2027-09-06",
      endsOn: "2027-09-09",
      wholeCompany: true,
    },
    {
      name: eid.name,
      secondName: eid.secondName,
      startsOn: "2027-05-23",
      endsOn: "2027-05-26",
      wholeCompany: true,
    },
  ]);
});

/**
 * @given A day that a Holiday holds.
 * @when It is focused, arrowed from, opened and left with Escape.
 * @then The name shows on focus and the arrows follow the reading direction.
 */
test("is worked from the keyboard, and names a holiday on focus", async ({ page }, info) => {
  const locale = info.project.name.endsWith("rtl") ? "ar" : "en";
  await signedIn(page, locale);

  await day(page, "2027-05-16").focus();
  await expect(page.getByRole("tooltip")).toBeVisible();
  // The next day is to the reading direction's side.
  await page.keyboard.press(locale === "ar" ? "ArrowLeft" : "ArrowRight");
  await expect(day(page, "2027-05-17")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("form")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("form")).toHaveCount(0);
  await expect(day(page, "2027-05-17")).toBeFocused();
});

/**
 * @given A phone-sized screen.
 * @when The page opens.
 * @then The coming list is above the months, which are in one column with no sideways scroll.
 */
test("puts what is coming and the form first on a phone", async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signedIn(page, info.project.name.endsWith("rtl") ? "ar" : "en");

  const list = await page.getByRole("complementary").last().boundingBox();
  const january = await day(page, "2027-01-01").boundingBox();
  const february = await day(page, "2027-02-01").boundingBox();
  expect(list!.y).toBeLessThan(january!.y);
  expect(february!.y).toBeGreaterThan(january!.y);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
  // A tap far down the year brings the form into view.
  await day(page, "2027-05-17").click();
  await expect(page.getByRole("form").getByRole("heading")).toBeInViewport();
});

/**
 * @given A new Holiday dated in another year than the one on screen.
 * @when It is saved.
 * @then The page goes to that year without asking about unsaved work.
 */
test("follows a Holiday saved into another year", async ({ page }, info) => {
  const locale = info.project.name.endsWith("rtl") ? "ar" : "en";
  const text = words[locale];
  const sent = await signedIn(page, locale);
  const form = page.getByRole("form");

  await page.getByRole("button", { name: text.open }).click();
  await form.getByLabel(text.name, { exact: true }).fill("Retreat");
  for (const [field, date] of [
    ["startsOn", "2028-01-03"],
    ["endsOn", "2028-01-04"],
  ]) {
    await page.locator(`#holiday-${field}`).click();
    const picker = page.getByRole("dialog");
    // The picker opens on April 2027; January 2028 is nine months on.
    for (let month = 0; month < 9; month += 1)
      await picker.getByRole("button", { name: text.nextMonth }).click();
    await picker
      .getByRole("grid")
      .getByText(String(Number(date.slice(8))), { exact: true })
      .click();
    await picker.getByRole("button", { name: text.apply }).click();
  }
  await form.getByRole("button", { name: text.add }).click();

  await expect(page).toHaveURL(/year=2028/);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByText(text.saved, { exact: true })).toBeVisible();
  expect(sent).toHaveLength(1);
});

/**
 * @given The saved message on the page.
 * @when A Holiday is pressed and the mouse moves a few pixels, on a wide and a narrow screen.
 * @then The Holiday stays where it is.
 */
test("does not move a Holiday when a press shifts nothing but a few pixels", async ({
  page,
}, info) => {
  const locale = info.project.name.endsWith("rtl") ? "ar" : "en";
  const text = words[locale];
  await signedIn(page, locale);
  const form = page.getByRole("form");

  async function pressAndShake(date: string) {
    const cell = day(page, date);
    await cell.scrollIntoViewIfNeeded();
    const box = (await cell.boundingBox())!;
    const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.waitForTimeout(200);
    for (const step of [1, 2, 3]) await page.mouse.move(x, y + step);
    await page.mouse.up();
    await expect(form.getByRole("button", { name: text.change })).toBeDisabled();
  }

  await drag(page, "2027-09-06", "2027-09-09");
  await page.mouse.up();
  await form.getByLabel(text.name, { exact: true }).fill("Retreat");
  await form.getByRole("button", { name: text.add }).click();
  await expect(page.getByText(text.saved, { exact: true })).toBeVisible();
  await pressAndShake("2027-05-17");

  await page.keyboard.press("Escape");
  await page.setViewportSize({ width: 900, height: 700 });
  await pressAndShake("2027-05-17");
});

const copyWords = {
  en: {
    from: "Copy from 2027",
    title: "Copy 2027 to 2028",
    add: "Add 3 holidays",
    done: "Holidays added",
  },
  ar: {
    from: "نسخ من 2027",
    title: "نسخ عطلات 2027 إلى 2028",
    add: "إضافة 3 عطلات",
    done: "أُضيفت العطلات",
  },
};

/**
 * @given An empty year after one with Holidays, in either reading direction.
 * @when Last year's are copied, one is dragged a week on and they are added.
 * @then The whole draft is sent once, with the dragged one on its new date.
 */
test("copies last year's Holidays, moving one on the calendar", async ({ page }, info) => {
  const text = copyWords[info.project.name.endsWith("rtl") ? "ar" : "en"];
  const sent = await signedIn(
    page,
    info.project.name.endsWith("rtl") ? "ar" : "en",
    "/company/holidays?year=2028",
  );

  await expect(page.getByRole("button", { name: text.from })).toHaveCount(1);
  await page.getByRole("button", { name: text.from }).click();
  await expect(page.getByRole("heading", { name: text.title })).toBeVisible();
  await drag(page, "2028-05-17", "2028-05-24");
  await page.mouse.up();
  await expect(day(page, "2028-05-23")).toHaveAttribute("data-draft", "true");
  await page.getByRole("button", { name: text.add }).click();
  await expect(page.getByText(text.done, { exact: true })).toBeVisible();

  expect(sent).toHaveLength(1);
  expect(sent[0]).toMatchObject({
    year: 2028,
    holidays: [
      { name: "Coptic Christmas", startsOn: "2028-01-07" },
      { name: eid.name, startsOn: "2028-05-23", endsOn: "2028-05-26" },
      { name: "Alexandria day", startsOn: "2028-07-26", branchPublicIds: [branch.publicId] },
    ],
  });
});

/**
 * @given A phone-sized screen.
 * @when Last year's Holidays are copied.
 * @then The list comes before the months with no sideways scroll.
 */
test("shows the draft list first on a phone", async ({ page }, info) => {
  const locale = info.project.name.endsWith("rtl") ? "ar" : "en";
  await page.setViewportSize({ width: 390, height: 844 });
  await signedIn(page, locale, "/company/holidays?year=2028");

  await page.getByRole("button", { name: copyWords[locale].from }).click();

  const title = page.getByRole("heading", { name: copyWords[locale].title });
  await expect(title).toBeInViewport();
  const list = await title.boundingBox();
  const january = await day(page, "2028-01-01").boundingBox();
  expect(list!.y).toBeLessThan(january!.y);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
});

const christmas = stored[2]!;
const corrections = [
  stored[0]!,
  {
    ...christmas,
    addedByCorrection: { at: "2027-02-01T09:00:00.000Z", reason: "Entered a day early" },
    corrected: null,
  },
  {
    ...christmas,
    publicId: "e0d67fb0-9562-4d94-a6d4-dce8e3ac17b6",
    startsOn: "2027-01-06",
    endsOn: "2027-01-06",
    addedByCorrection: null,
    corrected: {
      at: "2027-02-01T09:00:00.000Z",
      reason: "Entered a day early",
      replacedByPublicId: christmas.publicId,
    },
  },
];

const correcting = {
  en: {
    name: "Name",
    history: "History",
    reason: "Reason for the correction",
    add: "Add as a correction",
    remove: "Remove",
    removed: "Holiday removed",
    saved: "Correction saved",
  },
  ar: {
    name: "الاسم",
    history: "السجل",
    reason: "سبب التصحيح",
    add: "إضافة كتصحيح",
    remove: "إزالة",
    removed: "تمت إزالة العطلة",
    saved: "تم حفظ التصحيح",
  },
};

/**
 * @given Past days and a corrected Holiday, for someone who may correct.
 * @when Past days are dragged across and saved, then the corrected Holiday is removed.
 * @then Each is sent as a correction with its reason, and the earlier version shows on asking.
 */
test("corrects past days with a reason", async ({ page }, info) => {
  const locale = info.project.name.endsWith("rtl") ? "ar" : "en";
  const text = correcting[locale];
  const sent = await signedIn(page, locale, "/company/holidays", {
    permissions: ["company-holidays:correct"],
    items: corrections,
  });
  const form = page.getByRole("form");
  await expect(day(page, "2027-01-06")).not.toHaveAttribute("data-band", /./);

  await drag(page, "2027-03-02", "2027-03-03");
  await page.mouse.up();
  await form.getByLabel(text.name, { exact: true }).fill("Storm");
  await form.getByLabel(text.reason).fill("Forgotten");
  await form.getByRole("button", { name: text.add }).click();
  await expect(page.getByRole("status").filter({ hasText: text.saved })).toBeVisible();

  await day(page, "2027-01-07").click();
  await expect(form.getByText("Entered a day early")).toHaveCount(0);
  await form.getByRole("button", { name: text.history }).click();
  await expect(form.getByText("Entered a day early").first()).toBeVisible();
  await form.getByRole("button", { name: text.remove }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel(text.reason).fill("Never happened");
  await dialog.getByRole("button", { name: text.remove }).click();
  await expect(page.getByRole("status").filter({ hasText: text.removed })).toBeVisible();

  expect(sent).toEqual([
    {
      holiday: {
        name: "Storm",
        secondName: null,
        startsOn: "2027-03-02",
        endsOn: "2027-03-03",
        wholeCompany: true,
      },
      reason: "Forgotten",
    },
    { replacesPublicId: christmas.publicId, reason: "Never happened" },
  ]);
});
