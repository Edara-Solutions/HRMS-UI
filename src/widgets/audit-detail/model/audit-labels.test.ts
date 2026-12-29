import { describe, expect, it } from "bun:test";

import { auditNamespace } from "@/features/audit-filters";
import { i18next } from "@/shared/i18n";

import { auditEnumLabel, auditFieldLabel, isAuditEnumField } from "./audit-labels";

const t = i18next.getFixedT("en", auditNamespace);

describe("audit labels", () => {
  it("reads a payload field's authored label", () => {
    expect(auditFieldLabel(t, "taxNumber")).toBe("Tax number");
  });

  it("names the fields the contract closes to a fixed set of values", () => {
    expect(isAuditEnumField("status")).toBe(true);
    // `field` carries the names of changed fields, not enum values.
    expect(isAuditEnumField("field")).toBe(false);
  });

  /**
   * @given An audit entry about a Day Change.
   * @when It is read in each language.
   * @then Its event, its fields and where the day came from are all named in words.
   */
  it.each([
    [
      "en",
      ["Day change added", "Day change replaced", "Planned day change cancelled"],
      ["Date", "Day", "Day change"],
      ["Day change", "Shift", "No schedule"],
    ],
    [
      "ar",
      ["تمت إضافة تغيير ليوم", "تم استبدال تغيير يوم", "تم إلغاء تغيير يوم مخطط"],
      ["التاريخ", "اليوم", "تغيير اليوم"],
      ["تغيير لهذا اليوم", "الوردية", "لا يوجد جدول"],
    ],
  ])("names a Day Change entry in %s", async (locale, events, fields, sources) => {
    await i18next.loadLanguages(locale);
    const read = i18next.getFixedT(locale, auditNamespace);

    expect(
      ["added", "replaced", "cancelled"].map((end) => read(`company.day_change.${end}`)),
    ).toEqual(events);
    expect(
      ["date", "day", "dayChangePublicId"].map((field) => auditFieldLabel(read, field)),
    ).toEqual(fields);
    expect(
      ["DAY_CHANGE", "SHIFT", "NONE"].map((value) => auditEnumLabel(read, "source", value)),
    ).toEqual(sources);
  });

  it("derives an enum value from its token", () => {
    expect(auditEnumLabel(t, "status", "IN_PROGRESS")).toBe("In progress");
  });

  it("derives a lowercase enum value too", () => {
    expect(auditEnumLabel(t, "operation", "onboarding")).toBe("Onboarding");
  });

  it("prefers an authored override where the derived form misleads", () => {
    expect(auditEnumLabel(t, "stepType", "SET_COMPANY_PROFILE")).toBe("Company profile");
  });

  it("still reads as words for a value the contract adds later", () => {
    expect(auditEnumLabel(t, "status", "AWAITING_REVIEW")).toBe("Awaiting review");
  });
});
