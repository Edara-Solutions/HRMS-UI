import { afterEach, describe, expect, it } from "bun:test";

import { cleanup, render, screen, waitFor } from "@testing-library/react";

import { usePreferencesStore } from "@/shared/config";
import { i18next, type SupportedLocale } from "@/shared/i18n";
import { formatCalendarDate } from "@/shared/lib/format-date";

import { AuditDetail } from "./audit-detail";

const baseProps = {
  portal: "platform" as const,
  targets: [{ targetType: "employee", publicId: "employee-1" }],
  occurredAt: "2026-08-18T09:12:34.000Z",
  locale: "en" as const,
  eventKey: "user.lifecycle.updated",
  eventVersion: 1,
};

const morningShift = [{ start: "08:00", end: "16:00" }];
const onsiteDay = { kind: "onsite", periods: morningShift };
const hours = (day: object) => ({ days: [day, { kind: "off" }], worksOnHolidays: false });
const assigned = {
  shiftPublicId: "0d6c1f0e-1111-4c22-9a33-444455556666",
  shiftName: "Night",
  shiftSecondName: null,
  startsOn: "2027-06-01",
  endsOn: null,
  cycleStartsOn: null,
};
const dayChange = {
  dayChangePublicId: "7b0e2a52-7b1d-4a57-9c7b-3f0f3a1c2d4e",
  date: "2027-06-01",
  previous: { source: "SHIFT", day: onsiteDay },
  new: { source: "DAY_CHANGE", day: { kind: "off" } },
};
const replacedDayChange = {
  ...dayChange,
  previous: { source: "DAY_CHANGE", day: { kind: "off" } },
  new: { source: "DAY_CHANGE", day: { kind: "remote", periods: morningShift } },
};
const hoursChange = {
  startsOn: "2027-06-01",
  endsOn: null,
  previousHours: hours(onsiteDay),
  newHours: hours({ kind: "remote", periods: morningShift }),
  replacedHours: [],
};
const assignment = {
  assignmentPublicId: "3c9a7d10-2222-4b11-8c44-555566667777",
  previous: null,
  new: assigned,
  replaced: [],
};

const night = { ...assigned, shiftSecondName: "ليلية", startsOn: "2027-01-01" };
/** As the server records it: one shortened, one cancelled and one day change cancelled. */
const followed = {
  assignments: [
    {
      assignmentPublicId: "3c9a7d10-2222-4b11-8c44-555566667777",
      previous: night,
      new: { ...night, endsOn: "2027-03-31" },
    },
    {
      assignmentPublicId: "8d1b6e42-3333-4c55-9d66-777788889999",
      previous: { ...night, startsOn: "2027-05-01", endsOn: "2027-05-31" },
      new: null,
    },
  ],
  cancelledDayChanges: ["2027-04-15"],
};

const correctedShift = {
  assignmentPublicId: "3c9a7d10-2222-4b11-8c44-555566667777",
  new: assigned,
  replaced: [{ ...assigned, startsOn: "2027-05-01" }],
};
const correctedDay = {
  date: "2027-06-01",
  dayChangePublicId: "7b0e2a52-7b1d-4a57-9c7b-3f0f3a1c2d4e",
  replacedPublicId: null,
  previous: { source: "SHIFT", day: onsiteDay },
  new: { source: "DAY_CHANGE", day: { kind: "off" } },
};

/** The rows of the payload as read, one string for each label and its value. */
function readRows(container: HTMLElement) {
  return [...container.querySelectorAll("[data-audit-renderer] dt")].map(
    (label) => `${label.textContent}: ${label.nextElementSibling?.textContent}`,
  );
}

async function renderIn(
  locale: SupportedLocale,
  eventKey: string,
  details: Record<string, unknown>,
) {
  usePreferencesStore.setState({ locale, displayTimeZone: "America/New_York" });
  await i18next.changeLanguage(locale);
  const view = render(
    <AuditDetail
      {...baseProps}
      targets={[]}
      locale={locale}
      eventKey={eventKey}
      details={details}
    />,
  );
  await screen.findByText(locale === "en" ? "What changed" : i18next.t("audit:chrome.whatChanged"));
  return view;
}

describe("AuditDetail", () => {
  const displayTimeZone = usePreferencesStore.getState().displayTimeZone;
  afterEach(async () => {
    cleanup();
    usePreferencesStore.setState({ locale: "en", displayTimeZone });
    await i18next.changeLanguage("en");
  });

  /**
   * @given A reader whose timezone is behind UTC.
   * @when Recorded days without a time are shown.
   * @then Each reads as the recorded day.
   */
  it("keeps a recorded day in every timezone", () => {
    usePreferencesStore.setState({ displayTimeZone: "America/New_York" });
    render(
      <AuditDetail
        {...baseProps}
        details={{
          effectiveFrom: "2026-03-01",
          changes: { endDate: { previous: null, current: "2026-03-01" } },
        }}
      />,
    );

    expect(screen.getAllByText("1 Mar 2026")).toHaveLength(2);
  });

  /**
   * @given An Arabic reader of an assignment change.
   * @when The change is read.
   * @then References, employment type and work location are all named in Arabic.
   */
  it("reads an assignment change in Arabic", async () => {
    usePreferencesStore.setState({ locale: "ar" });
    await i18next.changeLanguage("ar");
    const current = "a0d67fb0-9562-4d94-a6d4-dce8e3ac17b6";
    const { container } = render(
      <AuditDetail
        {...baseProps}
        locale="ar"
        eventKey="user.assignment.changed"
        eventVersion={2}
        details={{
          assignmentPublicId: current,
          changes: {
            level: { previous: null, current },
            employmentType: { previous: null, current: "FULL_TIME" },
            workLocation: { previous: null, current: "ONSITE" },
          },
        }}
      />,
    );

    expect(await screen.findByText("دوام كامل")).toBeInTheDocument();
    expect(await screen.findByText("من المقر", { exact: false })).toBeInTheDocument();
    expect(await screen.findByText("التعيين", { selector: "dt" })).toBeInTheDocument();
    expect(container).toHaveTextContent("المستوى " + current);
    expect(container).not.toHaveTextContent("Level");
  });

  /**
   * @given Assignment changes recording a Level as a public ID, and as the free text it once was.
   * @when Each change is read.
   * @then The ID reads as other references do and the text reads as it was written.
   */
  it.each([
    [2, "a0d67fb0-9562-4d94-a6d4-dce8e3ac17b6", "Level a0d67fb0-9562-4d94-a6d4-dce8e3ac17b6"],
    [1, "L3", "L3"],
  ])("reads a version %i assignment change", (eventVersion, current, shown) => {
    const { container } = render(
      <AuditDetail
        {...baseProps}
        eventKey="user.assignment.changed"
        eventVersion={eventVersion}
        details={{ changes: { level: { previous: null, current } } }}
      />,
    );

    const value = [...container.querySelectorAll("dd")].find((cell) =>
      cell.textContent?.includes(current),
    );
    expect(value).toHaveTextContent(shown);
    expect(container).not.toHaveTextContent("Unable to display value");
  });

  /**
   * @given A Day Change, a change of Shift hours or a Shift assignment, as recorded.
   * @when It is read in either language by someone behind UTC.
   * @then Nested values read as labelled words, hours and the recorded days, with no code left.
   * @reviewed 4bc27202ab3bbf5b726b9ac8
   */
  it.each([
    [
      "en",
      "company.day_change.added",
      dayChange,
      ["Date: 1 Jun 2027", "Previous: On site · 08:00–16:00 · Shift", "New: Day off · Day change"],
    ],
    [
      "ar",
      "company.day_change.added",
      dayChange,
      [
        `التاريخ: ${formatCalendarDate("2027-06-01", "ar")}`,
        "السابق: من المقر · 08:00–16:00 · الوردية",
        "الجديد: راحة · تغيير لهذا اليوم",
      ],
    ],
    [
      "en",
      "company.day_change.replaced",
      replacedDayChange,
      ["Previous: Day off · Day change", "New: Remote · 08:00–16:00 · Day change"],
    ],
    [
      "ar",
      "company.day_change.replaced",
      replacedDayChange,
      ["السابق: راحة · تغيير لهذا اليوم", "الجديد: عن بُعد · 08:00–16:00 · تغيير لهذا اليوم"],
    ],
    [
      "en",
      "company.shift.hours_changed",
      hoursChange,
      [
        "Starts on: 1 Jun 2027",
        "Last day: No end date",
        "Days: On site · 08:00–16:00Day off",
        "Days: Remote · 08:00–16:00Day off",
        "Works on holidays: No",
        "Replaced hours: None",
      ],
    ],
    [
      "ar",
      "company.shift.hours_changed",
      hoursChange,
      [
        `تبدأ في: ${formatCalendarDate("2027-06-01", "ar")}`,
        "الأيام: من المقر · 08:00–16:00راحة",
        "الأيام: عن بُعد · 08:00–16:00راحة",
      ],
    ],
    [
      "en",
      "company.shift_assignment.assigned",
      assignment,
      ["Previous: None", "Shift name: Night", "Starts on: 1 Jun 2027", "Replaced: None"],
    ],
    [
      "ar",
      "company.shift_assignment.assigned",
      assignment,
      ["اسم الوردية: Night", `تبدأ في: ${formatCalendarDate("2027-06-01", "ar")}`],
    ],
  ] as const)("reads %s %s", async (locale, eventKey, details, rows) => {
    const { container } = await renderIn(locale, eventKey, details);

    expect(readRows(container)).toEqual(expect.arrayContaining([...rows]));
    const read = container.querySelector("[data-audit-renderer] dl")?.textContent;
    expect(read).not.toContain(i18next.t("audit:chrome.unableToDisplay"));
    expect(read).not.toMatch(/field\.|enum\.|DAY_CHANGE|SHIFT|NONE|\d{4}-\d{2}-\d{2}(?!-)/);
  });

  /**
   * @given A correction of a past Shift and of a past day, read by someone who may correct.
   * @when Each event is read.
   * @then It is named in words with its reason.
   */
  it.each([
    [
      "en",
      "company.shift_assignment.corrected",
      "Past shift assignments corrected",
      correctedShift,
    ],
    ["ar", "company.shift_assignment.corrected", "صُححت إسنادات ورديات سابقة", correctedShift],
    ["en", "company.day_change.corrected", "Past day corrected", correctedDay],
    ["ar", "company.day_change.corrected", "صُحح يوم سابق", correctedDay],
  ] as const)("reads a correction with its reason (%s %s)", async (locale, key, title, details) => {
    const { container } = await renderIn(locale, key, { ...details, reason: "Wrong rota canary" });

    expect(i18next.t(`audit:${key}`)).toBe(title);
    expect(readRows(container)).toContain(`${i18next.t("audit:field.reason")}: Wrong rota canary`);
    const read = container.querySelector("[data-audit-renderer] dl")?.textContent;
    expect(read).not.toContain(i18next.t("audit:chrome.unableToDisplay"));
    expect(read).not.toMatch(/field\.|enum\.|replacedPublicId|Replaced public/);
  });

  /**
   * @given A correction whose reason the reader is not sent.
   * @when It is read.
   * @then Nothing says there is a reason.
   */
  it.each([
    ["company.shift_assignment.corrected", correctedShift],
    ["company.day_change.corrected", correctedDay],
  ] as const)("does not mention a reason that was not sent (%s)", async (key, details) => {
    const { container } = await renderIn("en", key, { ...details, reason: null });

    expect(container).not.toHaveTextContent("Reason");
  });

  /**
   * @given Shifts changed to stay inside new employment dates.
   * @when The event is read in either language.
   * @then Each assignment reads before and after, the cancelled one says so, and dates are words.
   */
  it.each([
    [
      "en",
      "Schedule adjusted to new employment dates",
      ["Shift assignments", "Cancelled day changes"],
      ["Last day: No end date", "New: Cancelled", "Shift name: Night", "Last day: 31 Mar 2027"],
    ],
    [
      "ar",
      "عُدّل جدول العمل تبعًا لتغيّر تواريخ التوظيف",
      ["تعيينات الورديات", "تغييرات يومية أُلغيت"],
      [
        "آخر يوم: بلا تاريخ انتهاء",
        "الجديد: أُلغي",
        `آخر يوم: ${formatCalendarDate("2027-03-31", "ar")}`,
      ],
    ],
  ] as const)("reads Shifts that followed employment (%s)", async (locale, title, labels, rows) => {
    const key = "company.shift_assignment.employment_followed";
    const { container } = await renderIn(locale, key, followed);

    expect(i18next.t(`audit:${key}`)).toBe(title);
    expect(readRows(container)).toEqual(expect.arrayContaining([...rows]));
    const read = container.querySelector("[data-audit-renderer] dl")?.textContent;
    for (const label of labels) expect(read).toContain(label);
    expect(read).toContain(formatCalendarDate("2027-04-15", locale));
    expect(read).not.toMatch(/field\.|enum\.|\d{4}-\d{2}-\d{2}(?!-)/);
  });

  /**
   * @given A day with hours, read in Arabic.
   * @when Its range is shown.
   * @then The range keeps its left-to-right order.
   */
  it("keeps a range of hours left to right in Arabic", async () => {
    const { container } = await renderIn("ar", "company.day_change.added", dayChange);

    expect(container.querySelector('bdi[dir="ltr"]')).toHaveTextContent("08:00–16:00");
  });

  /**
   * @given A Lead recorded with a source typed as free text.
   * @when It is read in either language.
   * @then The source reads exactly as it was recorded.
   */
  it.each(["en", "ar"] as const)("shows a free-text source as recorded (%s)", async (locale) => {
    await renderIn(locale, "lead.lifecycle.created", { source: "CRM", status: "PENDING" });

    expect(screen.getByText("CRM")).toBeInTheDocument();
  });

  /**
   * @given An event recording lists of permissions and role IDs.
   * @when It is read.
   * @then Every entry is listed.
   */
  it("lists recorded lists entry by entry", async () => {
    const roleId = "a0d67fb0-9562-4d94-a6d4-dce8e3ac17b6";
    const { container } = await renderIn("en", "platform.role.updated", {
      addedActions: ["plans:read", "plans:manage"],
      removedActions: [],
      rolePublicIds: [roleId],
    });

    expect(readRows(container)).toEqual([
      "Added permissions: plans:readplans:manage",
      "Removed permissions: None",
      `Roles: ${roleId}`,
    ]);
  });

  /**
   * @given A Platform User's profile change, recording the names of the changed profile fields.
   * @when It is read in either language.
   * @then Each field is named in words.
   */
  it.each([
    [
      "en",
      [
        "First name",
        "Last name",
        "Staff code",
        "Job title",
        "Team",
        "Start date",
        "Language code",
        "Time zone",
        "Photo",
      ],
    ],
    [
      "ar",
      [
        "الاسم الأول",
        "اسم العائلة",
        "رمز الموظف",
        "المسمى الوظيفي",
        "الفريق",
        "تاريخ البدء",
        "رمز اللغة",
        "المنطقة الزمنية",
        "الصورة",
      ],
    ],
  ] as const)("names the changed profile fields in %s", async (locale, words) => {
    const { container } = await renderIn(locale, "platform.user.profile-updated", {
      fields: [
        "firstName",
        "lastName",
        "staffCode",
        "jobTitle",
        "team",
        "startedAt",
        "locale",
        "timezone",
        "photoUrl",
      ],
    });

    await waitFor(() =>
      expect([...container.querySelectorAll("li")].map((item) => item.textContent)).toEqual([
        ...words,
      ]),
    );
  });

  /**
   * @given A day whose hours end on the following day.
   * @when It is read in either language.
   * @then The range says it ends the next day.
   */
  it.each([
    ["en", "New: On site · 22:00–06:00, ends the next day · Day change"],
    ["ar", "الجديد: من المقر · 22:00–06:00، تنتهي في اليوم التالي · تغيير لهذا اليوم"],
  ] as const)("says an overnight range ends the next day in %s", async (locale, row) => {
    const night = { kind: "onsite", periods: [{ start: "22:00", end: "06:00" }] };
    const { container } = await renderIn(locale, "company.day_change.added", {
      ...dayChange,
      new: { source: "DAY_CHANGE", day: night },
    });

    await waitFor(() => expect(readRows(container)).toContain(row));
  });

  it("dispatches field diffs by payload shape", () => {
    const { container } = render(
      <AuditDetail
        {...baseProps}
        details={{ changes: [{ field: "name", before: "Old", after: "New" }] }}
      />,
    );

    expect(container.querySelector('[data-audit-renderer="field-diff"]')).toBeInTheDocument();
    expect(screen.getByText("Old")).toBeInTheDocument();
    expect(screen.getByText("New")).toBeInTheDocument();
  });

  it("dispatches changed-field lists by payload shape", () => {
    const { container } = render(
      <AuditDetail
        {...baseProps}
        details={{ changedFields: ["employeeCode", "status"], status: "IN_PROGRESS" }}
      />,
    );

    expect(
      container.querySelector('[data-audit-renderer="changed-field-list"]'),
    ).toBeInTheDocument();
    expect(screen.getByText("Employee code")).toBeInTheDocument();
    expect(screen.getByText("In progress")).toBeInTheDocument();
  });

  it("collapses transition pairs into a single before-to-after line", () => {
    render(
      <AuditDetail
        {...baseProps}
        details={{ previousStatus: "PENDING", status: "COMPLETED", reason: "Accepted" }}
      />,
    );

    expect(screen.getAllByText("Status")).toHaveLength(1);
    expect(screen.getByText("Pending")).toBeInTheDocument();
    expect(screen.getByText("Completed")).toBeInTheDocument();
  });

  /**
   * @given A version 2 job update that changed only the second name, and one with no second name at all.
   * @when Its details are shown.
   * @then An unchanged name appears once without an arrow, and an absent pair is left out.
   */
  it.each([
    [{ previousSecondName: null, secondName: "محاسب" }, 1],
    [{ previousSecondName: null, secondName: null }, 0],
  ])("shows unchanged pairs once: %o", (second, arrows) => {
    render(
      <AuditDetail
        {...baseProps}
        eventKey="company_job.updated"
        eventVersion={2}
        details={{ previousName: "Accountant", name: "Accountant", ...second }}
      />,
    );

    expect(screen.getAllByText("Accountant")).toHaveLength(1);
    expect(screen.queryAllByText("changed to")).toHaveLength(arrows);
    expect(screen.queryAllByText("Second name")).toHaveLength(arrows);
  });

  /**
   * @given A level that moved from third to first place.
   * @when Its details are shown.
   * @then The position reads as one transition and the unchanged names appear once.
   */
  it("shows a level move as a position transition", () => {
    render(
      <AuditDetail
        {...baseProps}
        eventKey="company_level.moved"
        details={{ name: "Senior", secondName: "خبير", previousPosition: 3, position: 1 }}
      />,
    );

    expect(screen.getAllByText("Position")).toHaveLength(1);
    expect(screen.getByText("Position").nextElementSibling).toHaveTextContent("3changed to1");
    expect(screen.getAllByText("Senior")).toHaveLength(1);
    expect(screen.getAllByText("خبير")).toHaveLength(1);
  });

  it("resolves entity references against targets", () => {
    render(<AuditDetail {...baseProps} details={{ employeePublicId: "employee-1" }} />);

    expect(
      screen
        .getAllByText(/Employee/)
        .some((element) => element.textContent?.includes("employee-1")),
    ).toBe(true);
  });

  it("formats conventional and exceptional instant fields without exposing ISO reading text", () => {
    const { container } = render(
      <AuditDetail
        {...baseProps}
        details={{
          activatedAt: "2026-08-18T09:12:34.000Z",
          effectiveFrom: "2026-08-18T09:12:34.000Z",
        }}
      />,
    );

    const readingValues = [...container.querySelectorAll("dd")].map(
      (element) => element.textContent,
    );
    expect(readingValues).toHaveLength(2);
    expect(readingValues.every((value) => !value?.includes("2026-08-18T09:12:34.000Z"))).toBe(true);
  });

  it("states boolean predicates as facts", () => {
    render(<AuditDetail {...baseProps} details={{ isPrimary: true, hasEmail: false }} />);

    expect(screen.getByText("Yes")).toBeInTheDocument();
    expect(screen.getByText("No")).toBeInTheDocument();
  });

  it("renders available request origin metadata", () => {
    render(
      <AuditDetail
        {...baseProps}
        details={{}}
        origin={{ ip: "203.0.113.10", userAgent: "Audit client" }}
      />,
    );

    expect(screen.getByText("203.0.113.10")).toBeInTheDocument();
    expect(screen.getByText("Audit client")).toBeInTheDocument();
  });
});
