import { describe, expect, it } from "bun:test";

import { buildNavGroups } from "./nav-items";

const company = (permissions: string[], owner = false) =>
  ({ audience: "company", authenticated: true, permissions, owner }) as const;
const platform = (permissions: string[]) =>
  ({ audience: "platform", authenticated: true, permissions }) as const;
const outline = (groups: ReturnType<typeof buildNavGroups>) =>
  groups.map((group) => [group.title, group.items.map((item) => item.label)]);

describe("sidebar group map", () => {
  /**
   * @given A signed-in Company or Platform identity with no permissions.
   * @when The sidebar groups are built.
   * @then Only the Overview group with Dashboard remains, with no me-pages and no empty groups.
   */
  it.each(["company", "platform"] as const)(
    "keeps %s me-pages out of the sidebar and hides empty groups",
    (audience) => {
      const groups = buildNavGroups({ audience, authenticated: true, permissions: [] }, "en");
      expect(outline(groups)).toEqual([["Overview", ["Dashboard"]]]);
    },
  );

  /**
   * @given A Company Owner.
   * @when The sidebar groups are built.
   * @then Every Company workflow sits in its agreed group.
   * @reviewed bc15141e547b15b559c903cf
   */
  it("places the Owner's Company workflows in the agreed groups with dev labels", () => {
    expect(outline(buildNavGroups(company([], true), "en"))).toEqual([
      [
        "Overview",
        [
          "Dashboard",
          "Company profile",
          "Setup checklist",
          "Branches",
          "Departments",
          "Jobs",
          "Levels",
          "Shifts",
          "Holidays",
        ],
      ],
      ["Workforce", ["People", "Shift assignments", "Employee schedules", "Roles"]],
      ["Operations", ["Email settings", "Notification routing", "Audit Log"]],
    ]);
  });

  /**
   * @given Someone who may assign Shifts, and someone who may only read them.
   * @when The sidebar groups are built.
   * @then Only the first is offered Shift assignments.
   */
  it("offers Shift assignments only to who may assign", () => {
    expect(outline(buildNavGroups(company(["company-shifts:assign"]), "ar"))).toContainEqual([
      "القوى العاملة",
      ["توزيع الورديات"],
    ]);
    const reading = outline(buildNavGroups(company(["company-shifts:read"]), "en"));
    expect(reading.flatMap(([, labels]) => labels)).not.toContain("Shift assignments");
  });

  it("keeps permission filtering per entry", () => {
    expect(outline(buildNavGroups(company(["roles:read", "audit-events:read"]), "ar"))).toEqual([
      ["نظرة عامة", ["لوحة التحكم"]],
      ["القوى العاملة", ["الأدوار"]],
      ["العمليات", ["سجل التدقيق"]],
    ]);
  });

  it("lays out the full Platform map for a broad operator", () => {
    const groups = buildNavGroups(
      platform([
        "companies:read",
        "company-subscriptions:read",
        "leads:read",
        "plans:read",
        "lead-conversion-requests:read",
        "platform-users:read",
        "platform-roles:read",
        "announcements:read",
        "notification-settings:manage",
        "email-types:read",
        "emails:delivery:list",
        "emails:sending:read",
        "audit-events:read",
      ]),
      "en",
    );
    expect(outline(groups)).toEqual([
      ["Overview", ["Dashboard"]],
      ["Management", ["Companies", "Subscriptions", "Leads", "Plans"]],
      ["Requests", ["Conversion requests"]],
      ["People & access", ["Platform people", "Platform roles"]],
      [
        "Communications",
        [
          "Announcements",
          "Notifications",
          "Email templates",
          "Email deliveries",
          "Sending controls",
        ],
      ],
      ["System", ["Audit Log"]],
    ]);
    expect(groups.flatMap((group) => group.items).every((item) => !item.href.includes("$"))).toBe(
      true,
    );
  });

  it("adds non-interactive Soon entries only when the switch is on", () => {
    const off = buildNavGroups(company([]), "en");
    const on = buildNavGroups(company([]), "en", { showUpcoming: true });
    expect(off.flatMap((group) => group.items).some((item) => item.upcoming)).toBe(false);
    expect(outline(on)).toEqual([
      ["Overview", ["Dashboard"]],
      ["Workforce", ["Org Chart", "Time Off", "Attendance"]],
      ["Finance", ["Payroll"]],
      ["Talent", ["Recruitment", "Onboarding", "Performance"]],
      ["Operations", ["Documents", "Approvals", "Reports"]],
    ]);
  });

  it("badges counts above zero and marks pending requests for attention", () => {
    const items = buildNavGroups(
      platform(["companies:read", "leads:read", "lead-conversion-requests:read"]),
      "en",
      { counts: { companies: 12, leads: 0, "conversion-requests": 3 } },
    ).flatMap((group) => group.items);
    const indicator = (path: string) =>
      items.find((item) => item.href === `/platform/${path}`)?.indicator;
    expect(indicator("companies")).toEqual({ count: 12, attention: false });
    expect(indicator("leads")).toBeUndefined();
    expect(indicator("conversion-requests")).toEqual({ count: 3, attention: true });
  });

  it("never badges an entry the caller cannot open", () => {
    const items = buildNavGroups(company([]), "en", { counts: { people: 9 } }).flatMap(
      (group) => group.items,
    );
    expect(items.some((item) => item.indicator)).toBe(false);
  });
});

describe("own and team schedules in the sidebar", () => {
  const overview = (options: { personal?: boolean; hasTeam?: boolean }) =>
    outline(buildNavGroups(company([]), "en", options))[0]?.[1];

  /**
   * @given A signed-in employee with no permissions.
   * @when The sidebar is built for their own session, with and without people reporting to them.
   * @then My schedule is there, and My team's schedule only when someone reports to them.
   */
  it("offers the team's week only to someone with direct reports", () => {
    expect(overview({ personal: true })).toEqual(["Dashboard", "My schedule"]);
    expect(overview({ personal: true, hasTeam: true })).toEqual([
      "Dashboard",
      "My schedule",
      "My team's schedule",
    ]);
  });

  /**
   * @given A support session.
   * @when The sidebar is built.
   * @then Neither schedule is offered.
   */
  it("offers neither to a support session", () => {
    expect(overview({ personal: false, hasTeam: true })).toEqual(["Dashboard"]);
  });
});
