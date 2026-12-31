import { beforeAll, describe, expect, it } from "bun:test";
import { readFileSync } from "node:fs";

import i18next from "i18next";

import type { SupportedLocale } from "@/shared/i18n";
import { formatCalendarDate } from "@/shared/lib/format-date";

import { NOTIFICATION_CATALOG } from "./notification-catalog";
import { resolveNotificationCopy } from "./notification-copy";

const readCopy = (locale: SupportedLocale) =>
  JSON.parse(readFileSync(`public/locales/${locale}/notification.json`, "utf8"));

const copyInstance = i18next.createInstance();

const arabicStart = formatCalendarDate("2027-06-01", "ar");
const arabicEnd = formatCalendarDate("2027-06-14", "ar");

/** One sample per v1 catalog type, carrying the params its backend schema declares. */
const SAMPLE_PARAMS: Record<string, Record<string, unknown>> = {
  "platform.lead-created": {},
  "platform.conversion-requested": {},
  "company.activated": {},
  "company.conversion-decided": { decision: "approved" },
  "company.announcement": {
    announcementPublicId: "a-0",
    message: {
      en: { title: "Company notice", body: "A message for your company." },
      ar: { title: "إشعار للشركة", body: "رسالة لشركتك." },
    },
  },
  "platform.announcement": {
    announcementPublicId: "a-1",
    message: {
      en: { title: "Scheduled maintenance", body: "Edara is upgrading on Friday." },
      ar: { title: "صيانة مجدولة", body: "سيتم تحديث إدارة يوم الجمعة." },
    },
  },
  "company.subscription-changed": { planName: "Growth", status: "active" },
  "company.role-assigned": { roleName: "Payroll Manager" },
  "company.user-joined": {},
  "company.holiday-added": { holidayName: "Eid", startsOn: "2027-06-01", endsOn: "2027-06-04" },
  "company.holidays-added": { year: 2028 },
  "company.holiday-moved": { holidayName: "Eid", startsOn: "2027-06-01", endsOn: "2027-06-04" },
  "company.holiday-cancelled": { holidayName: "Eid", startsOn: "2027-06-01" },
  "company.home-address-changed": {},
  "company.shift-assigned": { shiftName: "Night", date: "2027-06-01" },
  "company.shift-temporary": { shiftName: "Night", startsOn: "2027-06-01", endsOn: "2027-06-14" },
  "company.shift-change-cancelled": { date: "2027-06-01" },
  "company.shift-hours-changed": { shiftName: "Night", date: "2027-06-01" },
  "company.report-schedule-changed": { date: "2027-06-01" },
  "company.day-changed": { date: "2027-06-01" },
  "company.report-day-changed": { date: "2027-06-01" },
  "company.reports-schedules-changed": { date: "2027-06-01", count: 3 },
  "company.schedule-corrected": { startsOn: "2027-06-01", endsOn: "2027-06-14" },
  "company.reports-schedules-corrected": { date: "2027-06-01", count: 3 },
};

function copyFor(
  typeKey: string,
  locale: SupportedLocale,
  params = SAMPLE_PARAMS[typeKey] ?? {},
  typeVersion = 1,
) {
  const tier = typeKey.startsWith("platform.") ? "platform" : "company";
  return resolveNotificationCopy(
    tier,
    { typeKey, typeVersion, params },
    copyInstance.getFixedT(locale, "notification"),
    locale,
  );
}

describe("resolveNotificationCopy", () => {
  beforeAll(async () => {
    await copyInstance.init({
      lng: "en",
      fallbackLng: "en",
      ns: ["notification"],
      defaultNS: "notification",
      // The app keys every namespace flat, so its copy resolves the same way here.
      keySeparator: false,
      interpolation: { escapeValue: false },
      resources: {
        en: { notification: readCopy("en") },
        ar: { notification: readCopy("ar") },
      },
    });
  });

  it("renders every v1 catalog type in both locales", () => {
    for (const typeKey of NOTIFICATION_CATALOG.keys()) {
      for (const locale of ["en", "ar"] as const) {
        const copy = copyFor(typeKey, locale);

        expect(copy, `${typeKey} (${locale})`).not.toBeNull();
        expect(copy?.title, `${typeKey} (${locale}) title`).not.toContain("notifications.");
        expect(copy?.body, `${typeKey} (${locale}) body`).not.toContain("notifications.");
      }
    }
  });

  /**
   * @given A correction of past days that also changed every day after them.
   * @when The employee reads of it.
   * @then It says from when, with no last day, and one day alone is said once.
   */
  it("says a correction with no last day and one of a single day", () => {
    const startsOn = "2027-06-01";

    expect(copyFor("company.schedule-corrected", "en", { startsOn, endsOn: null })?.body).toBe(
      "Your schedule from 1 Jun 2027 on was corrected.",
    );
    expect(copyFor("company.schedule-corrected", "en", { startsOn, endsOn: startsOn })?.body).toBe(
      "Your schedule for 1 Jun 2027 was corrected.",
    );
    expect(
      copyFor("company.schedule-corrected", "ar", { startsOn, endsOn: null })?.body,
    ).not.toContain("{{");
  });

  it("interpolates typed params", () => {
    expect(copyFor("company.role-assigned", "en")?.body).toContain("Payroll Manager");
    expect(copyFor("company.subscription-changed", "en")?.body).toContain("Growth");
  });

  it("localizes closed enum params instead of interpolating the raw value", () => {
    expect(copyFor("company.conversion-decided", "en")?.title).toContain("approved");
    expect(copyFor("company.conversion-decided", "ar")?.title).toContain("مقبول");
  });

  it("takes the announcement's authored prose from params, falling back to en", () => {
    expect(copyFor("platform.announcement", "ar")?.title).toBe("صيانة مجدولة");

    const englishOnly = {
      announcementPublicId: "a-2",
      message: { en: { title: "Only English", body: "No Arabic authored." } },
    };
    expect(copyFor("platform.announcement", "ar", englishOnly)?.title).toBe("Only English");
  });

  it("gives an unknown type, a newer version, or another audience's type neutral copy", () => {
    const neutral = { title: "New notification", body: "There is an update in your workspace." };
    expect(copyFor("company.not-in-catalog", "en", { secret: "raw-param-canary" })).toEqual(
      neutral,
    );
    expect(copyFor("company.role-assigned", "en", { roleName: "Payroll Manager" }, 2)).toEqual(
      neutral,
    );
    expect(
      resolveNotificationCopy(
        "company",
        { typeKey: "platform.lead-created", typeVersion: 1, params: {} },
        copyInstance.getFixedT("en", "notification"),
        "en",
      ),
    ).toEqual(neutral);
    expect(copyFor("company.not-in-catalog", "ar", {}).title).toBe("إشعار جديد");
  });

  /**
   * @given A schedule notice carrying the params the backend declares for its type.
   * @when It is read in each language.
   * @then It says what changes or changed, with every date written in the reader's locale.
   */
  it.each([
    [
      "company.shift-assigned",
      {
        title: "Your shift is changing",
        body: "Your shift changes to Night from 1 Jun 2027.",
      },
      {
        title: "تتغيّر ورديتك",
        body: `تتغيّر ورديتك إلى Night اعتبارًا من ${arabicStart}.`,
      },
    ],
    [
      "company.shift-temporary",
      { title: "Temporary shift", body: "You work Night from 1 Jun 2027 to 14 Jun 2027." },
      { title: "وردية مؤقتة", body: `تعمل وفق وردية Night من ${arabicStart} إلى ${arabicEnd}.` },
    ],
    [
      "company.shift-change-cancelled",
      {
        title: "Shift change cancelled",
        body: "The shift change planned for 1 Jun 2027 was cancelled.",
      },
      { title: "أُلغي تغيير الوردية", body: `أُلغي تغيير الوردية المقرر في ${arabicStart}.` },
    ],
    [
      "company.shift-hours-changed",
      {
        title: "Shift days or hours are changing",
        body: "Night changes from 1 Jun 2027. Check your schedule.",
      },
      {
        title: "تتغيّر أيام الوردية أو ساعاتها",
        body: `تتغيّر وردية Night اعتبارًا من ${arabicStart}. راجع جدولك.`,
      },
    ],
    [
      "company.report-schedule-changed",
      {
        title: "A report's schedule is changing",
        body: "The schedule of someone who reports to you changes from 1 Jun 2027.",
      },
      {
        title: "يتغيّر جدول موظف يتبعك",
        body: `يتغيّر جدول موظف يتبعك اعتبارًا من ${arabicStart}.`,
      },
    ],
    [
      "company.reports-schedules-changed",
      {
        title: "Your reports' schedules are changing",
        body: "Schedules of people who report to you change from 1 Jun 2027 (3).",
      },
      {
        title: "تتغيّر جداول موظفين يتبعونك",
        body: `تتغيّر جداول 3 موظفين يتبعونك اعتبارًا من ${arabicStart}.`,
      },
    ],
    [
      "company.day-changed",
      { title: "Your schedule changed", body: "Your schedule for 1 Jun 2027 changed." },
      { title: "تغيّر جدولك", body: `تغيّر جدولك ليوم ${arabicStart}.` },
    ],
    [
      "company.report-day-changed",
      {
        title: "A report's schedule changed",
        body: "The schedule of someone who reports to you changed for 1 Jun 2027.",
      },
      {
        title: "تغيّر جدول موظف يتبعك",
        body: `تغيّر جدول موظف يتبعك ليوم ${arabicStart}.`,
      },
    ],
  ])("words %s in both languages", (typeKey, english, arabic) => {
    expect(copyFor(typeKey, "en")).toEqual(english);
    expect(copyFor(typeKey, "ar")).toEqual(arabic);
  });

  /**
   * @given A temporary Shift whose first and last day are the same.
   * @when The notice is read in each language.
   * @then It shows that one date.
   */
  it("shows one date for a one-day temporary Shift", () => {
    const oneDay = { shiftName: "Night", startsOn: "2027-06-01", endsOn: "2027-06-01" };

    expect(copyFor("company.shift-temporary", "en", oneDay).body).toBe(
      "You work Night on 1 Jun 2027.",
    );
    expect(copyFor("company.shift-temporary", "ar", oneDay).body).toBe(
      `تعمل وفق وردية Night يوم ${arabicStart}.`,
    );
  });

  /**
   * @given A change to the schedules of 2, 3, 11 or 100 people who report to the reader.
   * @when The notice is read in Arabic.
   * @then The people counted take the Arabic form for that number.
   */
  it.each([
    [2, `يتغيّر جدولا موظفَين يتبعانك اعتبارًا من ${arabicStart}.`],
    [3, `تتغيّر جداول 3 موظفين يتبعونك اعتبارًا من ${arabicStart}.`],
    [11, `تتغيّر جداول 11 موظفًا يتبعونك اعتبارًا من ${arabicStart}.`],
    [100, `تتغيّر جداول 100 موظف يتبعونك اعتبارًا من ${arabicStart}.`],
  ])("counts %i reports in Arabic", (count, body) => {
    const params = { date: "2027-06-01", count };

    expect(copyFor("company.reports-schedules-changed", "ar", params).body).toBe(body);
  });

  /**
   * @given A schedule notice missing one of its params.
   * @when It is read in each language.
   * @then Its copy renders uninterpolated, as for any type whose params cannot be read.
   */
  it("falls back to uninterpolated copy when a schedule param is missing", () => {
    expect(copyFor("company.shift-assigned", "en", { shiftName: "Night" }).body).toBe(
      "Your shift changes to {{shiftName}} from {{date}}.",
    );
    expect(copyFor("company.reports-schedules-changed", "en", { date: "2027-06-01" }).body).toBe(
      "Schedules of people who report to you change from {{date}} ({{count}}).",
    );
    expect(copyFor("company.reports-schedules-changed", "ar", { date: "2027-06-01" }).body).toBe(
      "تتغيّر جداول موظفين يتبعونك اعتبارًا من {{date}} (العدد: {{count}}).",
    );
  });

  /**
   * @given A schedule notice, and no page showing a Schedule.
   * @when Its click-through is looked up.
   * @then There is none, including for the notices about one report.
   */
  it("gives schedule notices no click-through", () => {
    const scheduleTypes = [
      "company.shift-assigned",
      "company.shift-temporary",
      "company.shift-change-cancelled",
      "company.shift-hours-changed",
      "company.report-schedule-changed",
      "company.reports-schedules-changed",
      "company.day-changed",
      "company.report-day-changed",
    ];

    for (const typeKey of scheduleTypes) {
      expect(NOTIFICATION_CATALOG.get(typeKey)?.route, typeKey).toBeNull();
    }
  });

  /**
   * @given The notice that one's home address was changed.
   * @when Its row is resolved.
   * @then It says so without any address and opens My profile.
   */
  it("opens My profile for an address change and says nothing of the address", () => {
    const route = NOTIFICATION_CATALOG.get("company.home-address-changed")?.route;

    expect(route?.(null)).toEqual({ to: "/company/me/profile" });
    expect(copyFor("company.home-address-changed", "en", {})).toMatchObject({
      title: "Your home address was changed",
      body: "Open My profile to see it.",
    });
  });

  const shiftNotices = [
    "company.shift-assigned",
    "company.shift-temporary",
    "company.shift-hours-changed",
  ];

  /**
   * @given A notice naming a Shift that has both names, the first one in either language.
   * @when It is read in each language.
   * @then It shows the reader's own name of the Shift.
   */
  it.each(shiftNotices)("names the Shift of %s in the reader's language", (typeKey) => {
    const englishFirst = {
      ...SAMPLE_PARAMS[typeKey],
      shiftName: "Night",
      shiftSecondName: "الليلية",
      shiftNameLanguage: "en",
    };
    const arabicFirst = {
      ...englishFirst,
      shiftName: "الليلية",
      shiftSecondName: "Night",
      shiftNameLanguage: "ar",
    };

    for (const params of [englishFirst, arabicFirst]) {
      expect(copyFor(typeKey, "en", params).body).toContain("Night");
      expect(copyFor(typeKey, "en", params).body).not.toContain("الليلية");
      expect(copyFor(typeKey, "ar", params).body).toContain("الليلية");
      expect(copyFor(typeKey, "ar", params).body).not.toContain("Night");
    }
  });

  /**
   * @given A notice naming a Shift with no second name, or sent before the names were recorded.
   * @when It is read in each language.
   * @then It shows the one name it carries.
   */
  it.each(shiftNotices)("keeps the one name of %s", (typeKey) => {
    const older = { ...SAMPLE_PARAMS[typeKey] };
    const single = { ...older, shiftSecondName: null, shiftNameLanguage: "en" };

    for (const params of [older, single]) {
      for (const locale of ["en", "ar"] as const) {
        expect(copyFor(typeKey, locale, params).body).toContain("Night");
      }
    }
  });
});
