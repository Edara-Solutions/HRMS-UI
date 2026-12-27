import { afterEach, describe, expect, it } from "bun:test";

import { cleanup, render, screen } from "@testing-library/react";

import { usePreferencesStore } from "@/shared/config";
import { i18next } from "@/shared/i18n";

import { AuditDetail } from "./audit-detail";

const baseProps = {
  portal: "platform" as const,
  targets: [{ targetType: "employee", publicId: "employee-1" }],
  occurredAt: "2026-08-18T09:12:34.000Z",
  locale: "en" as const,
  eventKey: "user.lifecycle.updated",
  eventVersion: 1,
};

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
