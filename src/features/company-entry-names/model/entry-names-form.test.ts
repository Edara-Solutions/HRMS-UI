import { describe, expect, it } from "bun:test";

import {
  entryNameDraft,
  entryNamePatch,
  entryNamesSchema,
  refusedNameField,
} from "./entry-names-form";

describe("entry name form values", () => {
  /**
   * @given Name pairs that are blank, too long, both in one language, or acceptable.
   * @when The form values are checked.
   * @then Each problem is reported on its own field, and an empty second name is accepted.
   */
  it.each([
    [{ name: " ", secondName: "" }, ["name:required"]],
    [{ name: "a".repeat(121), secondName: "" }, ["name:tooLong"]],
    [{ name: "Sales", secondName: "Selling" }, ["secondName:language"]],
    [{ name: "المبيعات", secondName: "البيع" }, ["secondName:language"]],
    [{ name: "Sales", secondName: " " }, []],
    [{ name: "المبيعات", secondName: "Sales" }, []],
  ])("checks %o", (values, problems) => {
    const issues = entryNamesSchema.safeParse(values).error?.issues ?? [];
    expect(issues.map((issue) => `${issue.path.join(".")}:${issue.message}`)).toEqual(problems);
  });

  /**
   * @given Form values with and without a second name, and the fields the reader changed.
   * @when The request bodies are built.
   * @then Creation omits an empty second name, and a patch holds only changes, clearing with null.
   */
  it("builds the create draft and the patch", () => {
    expect(entryNameDraft({ name: "Sales", secondName: "" })).toEqual({ name: "Sales" });
    expect(entryNameDraft({ name: "Sales", secondName: "المبيعات" })).toEqual({
      name: "Sales",
      secondName: "المبيعات",
    });
    expect(entryNamePatch({ name: "Sales", secondName: "" }, { secondName: true })).toStrictEqual({
      secondName: null,
    });
    expect(entryNamePatch({ name: "Sales", secondName: "" }, { name: true })).toStrictEqual({
      name: "Sales",
    });
  });

  /**
   * @given Another entry holds the names Sales and المبيعات.
   * @when A refused save is matched against it.
   * @then The second field is named only when the second name alone clashes, ignoring case and spaces.
   */
  it.each([
    [{ name: "Retail", secondName: " المبيعات " }, "secondName"],
    [{ name: "المبيعات", secondName: "SALES " }, "name"],
    [{ name: "sales", secondName: "التجزئة" }, "name"],
    [{ name: "Retail" }, "name"],
  ])("places the refusal of %o", (names, field) => {
    const others = [{ name: "Sales", nameLanguage: "en" as const, secondName: "المبيعات" }];
    expect(refusedNameField(names, others)).toBe(field as "name" | "secondName");
  });
});
