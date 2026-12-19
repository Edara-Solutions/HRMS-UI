import { expect, type Page, type Route, test } from "@playwright/test";

import arCommon from "../../public/locales/ar/common.json" with { type: "json" };
import ar from "../../public/locales/ar/platform-companies.json" with { type: "json" };
import arDashboard from "../../public/locales/ar/platform-dashboard.json" with { type: "json" };
import enCommon from "../../public/locales/en/common.json" with { type: "json" };
import en from "../../public/locales/en/platform-companies.json" with { type: "json" };
import enDashboard from "../../public/locales/en/platform-dashboard.json" with { type: "json" };
import { companySessionFixture, platformSessionFixture } from "../../src/test/audience-fixtures";
import { problemBody } from "../../src/test/operation-fakes";
import {
  companyActivationBody,
  companyBody,
  companyCommercialBody,
  companyCursorBody,
  companyIds,
  companyListBody,
  companyPermissions,
  companyPolicyBody,
  companySubscriptionBody,
} from "../../src/test/platform-company-fixtures";

interface Request {
  key: string;
  authorization: string | null;
  body: unknown;
}
async function open(
  page: Page,
  arabic: boolean,
  crossed = false,
  overrides: Record<string, (route: Route) => Promise<void>> = {},
  permissions = companyPermissions,
) {
  const session = platformSessionFixture({ permissions });
  const company = companySessionFixture();
  const narrow = arabic !== crossed;
  await page.setViewportSize(narrow ? { width: 390, height: 844 } : { width: 1280, height: 900 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.addInitScript(
    ({ session, company, arabic, narrow }) => {
      for (const [audience, identity] of [
        ["platform", session],
        ["company", company],
      ] as const)
        localStorage.setItem(
          `hrms-${audience}-session:v1`,
          JSON.stringify({
            version: 1,
            state: {
              audience,
              generation: `${audience}-generation`,
              eventKind: "replacement",
              session: identity,
            },
          }),
        );
      if (!localStorage.getItem("hrms-preferences:v2"))
        localStorage.setItem(
          "hrms-preferences:v2",
          JSON.stringify({
            version: 2,
            state: { locale: arabic ? "ar" : "en", theme: narrow ? "dark" : "light", scopes: {} },
          }),
        );
    },
    { session, company, arabic, narrow },
  );
  const requests: Request[] = [];
  await page.route("**/api/v1/**", async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    const key = `${request.method()} ${path}`;
    requests.push({
      key,
      authorization: request.headers().authorization ?? null,
      body: request.postData() ? JSON.parse(request.postData() ?? "") : undefined,
    });
    if (overrides[key]) return overrides[key](route);
    if (path === "/api/v1/platform/me") return route.fulfill({ json: session.user });
    if (path === "/api/v1/platform/companies")
      return route.fulfill({
        status: request.method() === "POST" ? 201 : 200,
        json: request.method() === "POST" ? companyBody() : companyListBody(),
      });
    if (path === "/api/v1/platform/companies/cursor")
      return route.fulfill({ json: companyCursorBody() });
    const root = `/api/v1/platform/companies/${companyIds.company}`;
    if (path === root)
      return request.method() === "DELETE"
        ? route.fulfill({ status: 204 })
        : route.fulfill({ json: companyBody({ lifecycleStatus: "ONBOARDING", timeZone: "UTC" }) });
    if (path === `${root}/access-policy`)
      return route.fulfill({
        json: request.method() === "PATCH" ? companyPolicyBody().policy : companyPolicyBody(),
      });
    if (path === `${root}/activation` || path === `${root}/activation/evaluate`)
      return route.fulfill({ json: companyActivationBody() });
    if (path === `${root}/commercial-config`)
      return route.fulfill({ json: companyCommercialBody() });
    if (path === `${root}/subscription` || path === `${root}/subscription/trial`)
      return route.fulfill({ json: companySubscriptionBody() });
    if (
      ["freeze", "unfreeze", "suspend", "unsuspend", "restore"].some(
        (command) => path === `${root}/${command}`,
      )
    )
      return route.fulfill({ status: 204 });
    if (path === "/api/v1/platform/company-subscriptions/expire-trials")
      return route.fulfill({ json: { expiredCount: 3 } });
    return route.fulfill({ status: 404, json: problemBody(404) });
  });
  return { requests, company };
}
async function noOverflow(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
}
test("Platform overview shows only live figures and permission-gated actions", async ({
  page,
}, info) => {
  const arabic = info.project.name === "chromium-rtl";
  const copy = arabic ? arDashboard : enDashboard;
  const { requests } = await open(page, arabic, false, {
    "GET /api/v1/platform/overview": (route) =>
      route.fulfill({
        json: {
          companies: {
            total: 10,
            byLifecycle: { ACTIVE: 8, ONBOARDING: 2 },
            createdThisMonth: 2,
            createdLastMonth: 3,
            latest: [
              {
                publicId: companyIds.company,
                name: "Acme Company",
                companyCode: "ACME",
                lifecycleStatus: "ACTIVE",
                createdAt: "2026-11-10T09:00:00.000Z",
              },
            ],
          },
        },
      }),
  });
  await page.goto("/platform/dashboard");
  await expect(
    page.getByRole("region", { name: copy["kpi.companies"], exact: true }),
  ).toContainText("10");
  await expect(page.getByRole("region", { name: copy["recentCompanies.title"] })).toContainText(
    "Acme Company",
  );
  await expect(page.getByRole("link", { name: copy.viewCompanies })).toHaveAttribute(
    "href",
    "/platform/companies",
  );
  await expect(page.getByRole("main")).not.toContainText(/SAR|99\.8%|Swift Systems/);
  expect(requests.some((request) => request.key.includes("/api/v1/company/"))).toBe(false);
  await noOverflow(page);
});
for (const crossed of [false, true])
  test(`Company workspace separates states and confirmed activation ${crossed ? "crossed themes" : "default themes"}`, async ({
    page,
  }, info) => {
    const arabic = info.project.name === "chromium-rtl";
    const copy = arabic ? ar : en;
    const { requests, company } = await open(page, arabic, crossed);
    await page.goto(`/platform/companies/${companyIds.company}`);
    await expect(page.getByRole("heading", { name: "Acme Company" })).toBeVisible();
    await expect(page.getByText(copy["registry.isActive"], { exact: true })).toBeVisible();
    await page.getByRole("tab", { name: copy["detail.tab.access"], exact: true }).click();
    await expect(page.getByText(copy["policy.title"], { exact: true })).toBeVisible();
    await page.getByRole("tab", { name: copy["detail.tab.subscription"], exact: true }).click();
    await expect(page.getByText(copy["commercial.title"], { exact: true })).toBeVisible();
    await expect(page.getByText(copy["subscription.title"], { exact: true })).toBeVisible();
    await page.getByRole("tab", { name: copy["detail.tab.setup"], exact: true }).click();
    await expect(page.getByText(copy["activation.title"], { exact: true })).toBeVisible();
    const evaluateKey = `POST /api/v1/platform/companies/${companyIds.company}/activation/evaluate`;
    expect(requests.filter((request) => request.key === evaluateKey)).toHaveLength(0);
    const trigger = page.getByRole("button", { name: copy["action.evaluate"], exact: true });
    await trigger.focus();
    await page.keyboard.press("Enter");
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await expect(trigger).toBeFocused();
    await trigger.click();
    await page
      .getByRole("dialog")
      .getByRole("button", { name: copy["action.evaluate"], exact: true })
      .click();
    await expect(page.getByRole("status")).toContainText(copy.done);
    expect(requests.filter((request) => request.key === evaluateKey)).toHaveLength(1);
    expect(requests.every((request) => request.authorization === "Bearer access-canary")).toBe(
      true,
    );
    expect(
      await page.evaluate(
        () => JSON.parse(localStorage.getItem("hrms-company-session:v1") ?? "{}").state.session,
      ),
    ).toEqual(company);
    await expect(page.locator("body")).not.toContainText("canary");
    await noOverflow(page);
    await page.getByRole("heading", { name: "Acme Company" }).scrollIntoViewIfNeeded();
    await page.screenshot({
      path: `test-results/s7-${arabic ? "ar" : "en"}-${crossed ? "crossed" : "default"}.png`,
      fullPage: true,
    });
    await page.evaluate(() => {
      document.documentElement.style.fontSize = "200%";
    });
    await noOverflow(page);
  });
test("registry create and known-ID restoration use dedicated safe contracts", async ({
  page,
}, info) => {
  const arabic = info.project.name === "chromium-rtl";
  const copy = arabic ? ar : en;
  const { requests } = await open(page, arabic);
  await page.route(
    "https://venkatvidyut.github.io/react-country-state-city/data/countriesminified.json",
    (route) =>
      route.fulfill({
        json: [
          { id: 65, name: "Egypt" },
          { id: 233, name: "United States" },
        ],
      }),
  );
  await page.goto("/platform/companies");
  await expect(page.getByRole("link", { name: "Acme Company" })).toBeVisible();
  await page.getByRole("button", { name: copy.create, exact: true }).click();
  const dialog = page.getByRole("dialog", { name: copy.create });
  await dialog.getByLabel(copy["field.name"]).fill("New Company");
  await dialog.getByLabel(copy["field.phoneNumber"]).fill("01012345678");
  await dialog.getByRole("combobox", { name: copy["field.country"] }).click();
  await page.getByRole("option", { name: "Egypt", exact: true }).click();
  await dialog.getByRole("button", { name: copy.create, exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/platform/companies/${companyIds.company}`));
  expect(
    requests.find((request) => request.key === "POST /api/v1/platform/companies")?.body,
  ).toEqual({
    name: "New Company",
    logo: null,
    website: null,
    phoneNumber: "01012345678",
    country: "Egypt",
    addressLine: null,
  });
  await page.getByRole("button", { name: copy["detail.edit"] }).click();
  const edit = page.getByRole("dialog", { name: copy["detail.edit"] });
  const country = edit.getByRole("combobox", { name: copy["field.country"] });
  await expect(country).toHaveText("Egypt");
  await country.click();
  await page.getByRole("option", { name: "United States", exact: true }).click();
  await edit.getByRole("button", { name: copy.save, exact: true }).click();
  await expect(edit).toBeHidden();
  expect(
    requests.find(
      (request) => request.key === `PATCH /api/v1/platform/companies/${companyIds.company}`,
    )?.body,
  ).toEqual({
    country: "United States",
  });
  await page.goto("/platform/companies");
  const restoreButton = page.getByRole("button", { name: copy["restore.title"] });
  await restoreButton.click();
  const restore = page.getByRole("dialog", { name: copy["restore.title"] });
  await restore.getByLabel(copy["restore.publicId"]).fill(companyIds.company);
  await restore.getByRole("button", { name: copy["restore.continue"] }).click();
  await expect(restore.getByRole("status")).toContainText(companyIds.company);
  await restore.getByRole("button", { name: copy["action.restore"], exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/platform/companies/${companyIds.company}`));
  expect(requests.filter((request) => request.key.endsWith("/restore"))).toHaveLength(1);
});
test("Company directory footer changes the server page and page size", async ({ page }, info) => {
  const arabic = info.project.name === "chromium-rtl";
  const copy = arabic ? ar : en;
  await open(page, arabic, false, {
    "GET /api/v1/platform/companies": (route) => {
      const search = new URL(route.request().url()).searchParams;
      const current = Number(search.get("page"));
      const limit = Number(search.get("limit"));
      return route.fulfill({
        json: {
          data: [companyBody({ name: `Acme ${current} ${limit}` })],
          meta: { page: current, limit, total: 18, totalPages: Math.ceil(18 / limit) },
        },
      });
    },
  });
  await page.goto("/platform/companies");
  const footer = page.getByRole("navigation", { name: copy.pagination });
  await expect(page.getByRole("link", { name: "Acme 1 10", exact: true })).toBeVisible();
  await expect(footer.getByRole("button", { name: copy.previous })).toBeDisabled();
  await footer.getByRole("button", { name: copy.next }).click();
  await expect(page.getByRole("link", { name: "Acme 2 10", exact: true })).toBeVisible();
  await expect(footer.getByRole("button", { name: copy.next })).toBeDisabled();
  await page.getByRole("combobox", { name: copy["registry.pageSize"] }).click();
  await page.getByRole("option", { name: "20", exact: true }).click();
  await expect(page.getByRole("link", { name: "Acme 1 20", exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("combobox", { name: copy["registry.pageSize"] })).toHaveText("20");
  await noOverflow(page);
});
test("Company trial extension submits the date and time chosen in the shared picker", async ({
  page,
}, info) => {
  const arabic = info.project.name === "chromium-rtl";
  const copy = arabic ? ar : en;
  const common = arabic ? arCommon : enCommon;
  const { requests } = await open(page, arabic);
  const trialPath = `/api/v1/platform/companies/${companyIds.company}/subscription/trial`;
  await page.goto(`/platform/companies/${companyIds.company}?section=subscription`);
  await page.getByRole("button", { name: copy["subscription.trialEndDate"], exact: true }).click();
  const picker = page.getByRole("dialog", { name: copy["subscription.trialEndDate"] });
  await picker.getByRole("button", { name: common["datePicker.nextMonth"] }).click();
  await picker.getByRole("grid").getByRole("button").first().click();
  await picker.getByLabel(copy["dateTime.minute"], { exact: true }).fill("35");
  const expected = await page.evaluate(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth() + 1, 1, 0, 35).toISOString();
  });
  await picker.getByRole("button", { name: copy["dateTime.apply"] }).click();
  await expect(picker).toBeHidden();
  await page.getByRole("textbox", { name: copy.reason, exact: true }).fill("Support extension");
  await page.getByRole("button", { name: copy["action.extendTrial"], exact: true }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: copy["action.extendTrial"], exact: true })
    .click();
  await expect
    .poll(() => requests.find((request) => request.key === `PATCH ${trialPath}`)?.body)
    .toEqual({
      trialEndDate: expected,
      reason: "Support extension",
    });
});
test("subscription samples filter independently of live Company actions", async ({
  page,
}, info) => {
  const arabic = info.project.name === "chromium-rtl";
  const copy = arabic ? ar : en;
  const { requests } = await open(page, arabic);
  await page.goto("/platform/subscriptions");
  const demo = page.getByRole("region", { name: copy["subscriptionDemo.title"] });
  await expect(demo).toContainText(copy["subscriptionDemo.badge"]);
  await expect(demo).toContainText("Nexus Technologies");
  await expect(page.getByRole("link", { name: copy["subscriptions.view"] })).toHaveAttribute(
    "href",
    `/platform/companies/${companyIds.company}`,
  );
  await demo
    .getByRole("group", { name: copy["subscriptionDemo.statusFilter"] })
    .getByRole("button", { name: copy["subscriptionDemo.status.TRIAL"] })
    .click();
  await expect(demo).not.toContainText("Nexus Technologies");
  await expect(demo).toContainText("CloudNine Solutions");
  expect(
    requests.filter((request) => request.key === "GET /api/v1/platform/companies/cursor"),
  ).toHaveLength(1);
  await noOverflow(page);
});
test("live subscription workspaces paginate using cursors and reset when page size changes", async ({
  page,
}, info) => {
  const arabic = info.project.name === "chromium-rtl";
  const copy = arabic ? ar : en;
  const common = arabic ? arCommon : enCommon;
  const cursorInputs: Array<{ limit: number; cursor: string | null }> = [];
  await open(page, arabic, false, {
    "GET /api/v1/platform/companies/cursor": (route) => {
      const { searchParams } = new URL(route.request().url());
      const cursor = searchParams.get("cursor");
      const limit = Number(searchParams.get("limit"));
      cursorInputs.push({ cursor, limit });
      return route.fulfill({
        json: {
          data: [companyBody({ name: cursor ? "Second workspace" : "First workspace" })],
          meta: { limit, nextCursor: cursor ? null : "next-workspace", hasMore: !cursor },
        },
      });
    },
  });
  await page.goto("/platform/subscriptions");
  const workspaces = page.getByRole("region", { name: copy["subscriptions.companies"] });
  const footer = workspaces.getByRole("navigation", { name: copy["subscriptions.pagination"] });
  await expect(workspaces.getByRole("link", { name: "First workspace" })).toBeVisible();
  await footer.getByRole("button", { name: common["table.next"] }).click();
  await expect(workspaces.getByRole("link", { name: "Second workspace" })).toBeVisible();
  await expect(footer.getByRole("button", { name: common["table.next"] })).toBeDisabled();
  await footer.getByRole("button", { name: common["table.previous"] }).click();
  await expect(workspaces.getByRole("link", { name: "First workspace" })).toBeVisible();
  await footer.getByRole("button", { name: common["table.next"] }).click();
  await expect(workspaces.getByRole("link", { name: "Second workspace" })).toBeVisible();
  await workspaces.getByRole("combobox", { name: common["table.pageSize"] }).click();
  await page.getByRole("option", { name: "20", exact: true }).click();
  await expect(workspaces.getByRole("link", { name: "First workspace" })).toBeVisible();
  await expect(footer.getByRole("button", { name: common["table.previous"] })).toBeDisabled();
  expect(cursorInputs).toContainEqual({ cursor: "next-workspace", limit: 10 });
  expect(cursorInputs.at(-1)).toEqual({ cursor: null, limit: 20 });
  await noOverflow(page);
});
test("failed global expiry remains indeterminate and reconciles without retry", async ({
  page,
}, info) => {
  const arabic = info.project.name === "chromium-rtl";
  const copy = arabic ? ar : en;
  const key = "POST /api/v1/platform/company-subscriptions/expire-trials";
  const { requests } = await open(page, arabic, false, {
    [key]: (route) => route.fulfill({ status: 500, json: problemBody(500) }),
  });
  await page.goto("/platform/subscriptions");
  await page.getByRole("button", { name: copy["expiry.action"], exact: true }).click();
  const dialog = page.getByRole("dialog");
  await expect(
    dialog.getByRole("button", { name: copy["expiry.action"], exact: true }),
  ).toBeDisabled();
  await dialog.getByRole("textbox").fill("EXPIRE");
  await dialog.getByRole("button", { name: copy["expiry.action"], exact: true }).click();
  await expect(page.getByRole("alert")).toContainText(copy["expiry.indeterminate"]);
  await expect(dialog).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: copy["expiry.action"], exact: true }),
  ).toBeDisabled();
  expect(requests.filter((request) => request.key === key)).toHaveLength(1);
  expect(
    requests.filter((request) => request.key === "GET /api/v1/platform/companies/cursor").length,
  ).toBeGreaterThan(1);
  await expect(page.locator("body")).not.toContainText("internal-detail-canary");
  await noOverflow(page);
});
test("foreign Company contracts disable actions and conceal data", async ({ page }, info) => {
  const arabic = info.project.name === "chromium-rtl";
  const copy = arabic ? ar : en;
  await open(page, arabic, false, {
    [`GET /api/v1/platform/companies/${companyIds.company}/activation`]: (route) =>
      route.fulfill({ json: { ...companyActivationBody(), companyPublicId: companyIds.other } }),
  });
  await page.goto(`/platform/companies/${companyIds.company}`);
  await page.getByRole("tab", { name: copy["detail.tab.setup"], exact: true }).click();
  await expect(page.getByText(copy.contract, { exact: true })).toBeVisible();
  await expect(
    page.getByRole("button", { name: copy["action.evaluate"], exact: true }),
  ).toHaveCount(0);
});
test("permission loss refreshes actor and removes affected controls", async ({ page }, info) => {
  const arabic = info.project.name === "chromium-rtl";
  const copy = arabic ? ar : en;
  let refused = false;
  const { requests } = await open(page, arabic, false, {
    [`POST /api/v1/platform/companies/${companyIds.company}/freeze`]: async (route) => {
      refused = true;
      await route.fulfill({ status: 403, json: problemBody(403) });
    },
    "GET /api/v1/platform/me": (route) =>
      route.fulfill({
        json: platformSessionFixture({
          permissions: refused ? ["companies:read"] : companyPermissions,
        }).user,
      }),
  });
  await page.goto(`/platform/companies/${companyIds.company}`);
  await page.getByRole("tab", { name: copy["detail.tab.access"], exact: true }).click();
  await page.getByRole("button", { name: copy["action.freeze"], exact: true }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: copy["action.freeze"], exact: true })
    .click();
  await expect(page.getByRole("button", { name: copy["action.freeze"], exact: true })).toHaveCount(
    0,
  );
  await expect(page.getByRole("alert")).toBeVisible();
  expect(requests.filter((request) => request.key.endsWith("/freeze"))).toHaveLength(1);
});
