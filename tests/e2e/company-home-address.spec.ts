import { expect, type Page, test } from "@playwright/test";

import arAccount from "../../public/locales/ar/people.json" with { type: "json" };
import enAccount from "../../public/locales/en/people.json" with { type: "json" };
import { companySessionFixture } from "../../src/test/audience-fixtures";
import { noTeam } from "../../src/test/schedule-fixtures";

const profile = {
  employeeCode: "EMP-1",
  phone: null,
  level: null,
  hireDate: "2026-04-01",
  locale: "en",
  timezone: null,
  photoUrl: null,
};
const countries = [
  { id: 65, name: "Egypt" },
  { id: 194, name: "Saudi Arabia" },
];

async function open(page: Page, arabic: boolean) {
  const session = companySessionFixture({ permissions: ["company-access-policies:read"] });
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
  let held: unknown = null;
  await page.route("**/countriesminified.json", (route) => route.fulfill({ json: countries }));
  await page.route("**/api/v1/**", async (route) => {
    const request = route.request();
    const key = `${request.method()} ${new URL(request.url()).pathname}`;
    if (key === "GET /api/v1/company/me") return route.fulfill({ json: session.user });
    if (key === "GET /api/v1/company/me/team-schedule") return route.fulfill({ json: noTeam });
    if (key === "GET /api/v1/company/notifications/unread-count")
      return route.fulfill({ json: { unreadCount: 0 } });
    if (key === "GET /api/v1/company/notifications")
      return route.fulfill({ json: { items: [], nextCursor: null, hasMore: false } });
    if (key === "GET /api/v1/company/me/profile") return route.fulfill({ json: profile });
    if (key === "GET /api/v1/company/access-policy")
      return route.fulfill({ json: { mode: "NORMAL", reason: null, effectiveUntil: null } });
    if (key.endsWith("/me/assignments") || key.endsWith("/me/employment-periods"))
      return route.fulfill({ json: { items: [] } });
    if (key === "GET /api/v1/company/me/address") return route.fulfill({ json: { address: held } });
    if (key === "PUT /api/v1/company/me/address") {
      const body = JSON.parse(request.postData() ?? "");
      sent.push(body);
      held = body.address;
      return route.fulfill({ json: { address: held } });
    }
    if (key === "DELETE /api/v1/company/me/address") {
      sent.push("removed");
      held = null;
      return route.fulfill({ status: 204 });
    }
    throw new Error(`Unexpected operation ${key}`);
  });
  return sent;
}

/**
 * @given An employee with no home address, in either reading direction and on a phone.
 * @when They add one by keyboard, change its city and remove it.
 * @then Each is sent once, focus stays in the section and the page does not scroll sideways.
 */
test("adds, changes and removes one's own home address", async ({ page }, info) => {
  const arabic = info.project.name === "chromium-rtl";
  const copy = arabic ? arAccount : enAccount;
  const sent = await open(page, arabic);
  await page.goto("/company/me/profile");
  const section = page.getByRole("region", { name: copy["address.title"] });
  const named = (name: string) => section.getByRole("button", { name, exact: true });
  const line = section.getByRole("textbox", { name: copy["address.field.addressLine"] });
  const city = section.getByRole("textbox", { name: copy["address.field.city"] });

  // The words that add it stand 16px under the last of the three lines.
  const gap = await named(copy["address.add"]).evaluate((button) => {
    const [line, words] = [...button.children]
      .slice(-2)
      .map((child) => child.getBoundingClientRect());
    return words.top - line.bottom;
  });
  expect.soft(Math.round(gap)).toBe(16);
  await expect.soft(section).toHaveCSS("padding-bottom", "0px");
  await named(copy["address.add"]).press("Enter");
  await expect(line).toBeFocused();
  await line.fill("12 Example Street, Building 3");
  await city.fill("Cairo");
  const country = section.getByRole("combobox");
  await expect(country).toBeEnabled();
  await section.getByRole("textbox", { name: copy["address.field.postalCode"] }).focus();
  await page.keyboard.press("Tab");
  await expect(country).toBeFocused();
  await page.keyboard.press("Enter");
  await page.getByRole("option", { name: "Egypt" }).click();
  await city.press("Enter");

  await expect(section.getByRole("status")).toHaveText(copy["address.saved"]);
  const edit = named(copy["address.editLabel"]);
  await expect(edit).toBeFocused();
  // Edit ends where the line above the section ends.
  const [own, button] = [await section.boundingBox(), await edit.boundingBox()];
  if (!own || !button) throw new Error("Nothing to measure");
  const ends = arabic ? button.x - own.x : own.x + own.width - (button.x + button.width);
  expect.soft(Math.round(ends)).toBe(0);
  await expect
    .soft(section.getByText("12 Example Street, Building 3"))
    .toHaveCSS("unicode-bidi", "isolate");
  await expect
    .soft(section.locator("address p").first())
    .toHaveCSS("direction", arabic ? "rtl" : "ltr");
  await edit.press("Enter");
  for (const name of [
    copy["address.field.addressLine"],
    copy["address.field.city"],
    copy["address.field.postalCode"],
  ])
    await expect
      .soft(section.getByRole("textbox", { name }))
      .toHaveCSS("text-align", arabic ? "right" : "start");
  await city.fill("Giza");
  await city.press("Enter");
  await expect(section).toContainText("Giza");

  await edit.press("Enter");
  await named(copy["address.remove"]).press("Enter");
  await expect(named(copy["address.keep"])).toBeFocused();
  await named(copy["address.remove"]).press("Enter");

  await expect(named(copy["address.add"])).toBeFocused();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1),
  ).toBe(true);
  const address = {
    addressLine: "12 Example Street, Building 3",
    city: "Cairo",
    country: "Egypt",
    postalCode: null,
  };
  expect(sent).toEqual([{ address }, { address: { ...address, city: "Giza" } }, "removed"]);
});

/**
 * @given The address form, and a page that has just moved under the country field.
 * @when The list is opened before the browser has reported that movement.
 * @then It stays open.
 */
test("keeps the country list open when the page moved just before", async ({ page }, info) => {
  const arabic = info.project.name === "chromium-rtl";
  const copy = arabic ? arAccount : enAccount;
  await open(page, arabic);
  await page.setViewportSize({ width: arabic ? 390 : 1280, height: 600 });
  await page.goto("/company/me/profile");
  const section = page.getByRole("region", { name: copy["address.title"] });
  await section.getByRole("button", { name: copy["address.add"], exact: true }).press("Enter");
  const country = section.getByRole("combobox");
  await expect(country).toBeEnabled();

  // Both in one task, so the scroll is reported only after the list has opened.
  const moved = await country.evaluate(async (trigger) => {
    const frame = () => new Promise((done) => requestAnimationFrame(done));
    trigger.scrollIntoView({ block: "end", behavior: "instant" });
    await frame();
    await frame();
    const main = trigger.closest("main");
    const before = main?.scrollTop ?? 0;
    main?.scrollBy({ top: -40, behavior: "instant" });
    if (trigger instanceof HTMLElement) trigger.click();
    return before - (main?.scrollTop ?? 0);
  });
  // Without a real movement this would pass whatever the list does.
  expect(moved).not.toBe(0);
  await page.evaluate(() => new Promise((done) => setTimeout(done, 200)));

  await expect(country).toHaveAttribute("aria-expanded", "true");
});
