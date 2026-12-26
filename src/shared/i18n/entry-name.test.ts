import { describe, expect, it } from "bun:test";

import { entryName, entryNameIn, nameLanguageOf, sortByEntryName } from "./entry-name";

const sales = { name: "Sales", nameLanguage: "en" as const, secondName: "المبيعات" };
const finance = { name: "المالية", nameLanguage: "ar" as const, secondName: null };

describe("entry names", () => {
  /**
   * @given One entry with both names and one with only an Arabic name.
   * @when A name is asked for in each language.
   * @then The reader gets their language where it exists and otherwise the name that does.
   */
  it("shows the reader's language and falls back to the existing name", () => {
    expect(entryName(sales, "ar")).toBe("المبيعات");
    expect(entryName(sales, "en")).toBe("Sales");
    expect(entryName(finance, "en")).toBe("المالية");
    expect(entryNameIn(finance, "en")).toBeNull();
  });

  /**
   * @given Entries whose order differs between their English and Arabic names.
   * @when They are sorted for each reader.
   * @then Each reader gets the order of the names they see, and the input is left alone.
   */
  it("sorts by the shown name", () => {
    const entries = [
      { name: "Sales", nameLanguage: "en" as const, secondName: "أمن" },
      { name: "Audit", nameLanguage: "en" as const, secondName: "مراجعة" },
    ];
    expect(sortByEntryName(entries, "en").map((entry) => entry.name)).toEqual(["Audit", "Sales"]);
    expect(sortByEntryName(entries, "ar").map((entry) => entry.name)).toEqual(["Sales", "Audit"]);
    expect(entries[0]?.name).toBe("Sales");
  });

  /**
   * @given Latin text, Arabic text, a mix, presentation forms, and Arabic digits or tatweel alone.
   * @when The language of each is worked out.
   * @then Only text holding an Arabic letter is Arabic, as the server decides it.
   */
  it.each([
    ["Sales", "en"],
    ["", "en"],
    ["المبيعات", "ar"],
    ["HR الموارد", "ar"],
    ["\uFE8D", "ar"],
    ["١٢٣", "en"],
    ["ـــ", "en"],
  ])("reads %p as %p", (text, language) => {
    expect(nameLanguageOf(text)).toBe(language as "en" | "ar");
  });
});
