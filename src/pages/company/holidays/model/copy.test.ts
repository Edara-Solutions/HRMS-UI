import { describe, expect, it } from "bun:test";

import type { Holiday } from "../api/holidays";
import { alreadyThere, bodyOfEntry, draftEntries, entryState, sameDay, stepped } from "./copy";

const holiday = (publicId: string, name: string, startsOn: string, endsOn = startsOn): Holiday => ({
  publicId,
  name,
  nameLanguage: "en",
  secondName: null,
  startsOn,
  endsOn,
  wholeCompany: true,
  branches: [],
  cancelled: false,
  canChange: true,
  canCancel: true,
});
const branch = (publicId: string, deleted = false) => ({
  publicId,
  name: publicId,
  nameLanguage: "en" as const,
  secondName: null,
  deleted,
});

describe("copying a year's Holidays", () => {
  /**
   * @given Dates of a year, one of them 29 February.
   * @when The same day is taken in another year.
   * @then The day and month stay, and 29 February becomes 28 February outside a leap year.
   */
  it("keeps the day of the year", () => {
    expect(sameDay("2027-05-16", 2028)).toBe("2028-05-16");
    expect(sameDay("2028-02-29", 2029)).toBe("2029-02-28");
    expect(sameDay("2028-02-29", 2032)).toBe("2032-02-29");
  });

  /**
   * @given Holidays of a year, one begun the year before and one cancelled.
   * @when The next year is drafted.
   * @then Only those that start in the year and stand are drafted, in order, keeping their length.
   */
  it("drafts the Holidays that start in the year", () => {
    const entries = draftEntries(
      [
        holiday("late", "Late", "2027-10-06"),
        holiday("before", "Before", "2026-12-31", "2027-01-02"),
        { ...holiday("gone", "Gone", "2027-03-01"), cancelled: true },
        holiday("eid", "Eid", "2027-05-16", "2027-05-19"),
      ],
      2028,
    );

    expect(
      entries.map(({ source, startsOn, endsOn }) => [source.publicId, startsOn, endsOn]),
    ).toEqual([
      ["eid", "2028-05-16", "2028-05-19"],
      ["late", "2028-10-06", "2028-10-06"],
    ]);
  });

  /**
   * @given A Holiday of some Branches, one of them deleted, and one whose only Branch is deleted.
   * @when They are drafted.
   * @then The deleted Branch is left out, and one with none left cannot be added.
   */
  it("leaves deleted Branches out", () => {
    const some = { ...holiday("some", "Some", "2027-07-26"), wholeCompany: false };
    const [kept, lost] = draftEntries(
      [
        { ...some, branches: [branch("a"), branch("b", true)] },
        { ...some, publicId: "lost", branches: [branch("b", true)] },
      ],
      2028,
    );

    expect(bodyOfEntry(kept!).branchPublicIds).toEqual(["a"]);
    expect(entryState(lost!, new Set(), "2027-04-20")).toBe("deleted");
  });

  /**
   * @given A new year that holds one Holiday moved to other dates, and a namesake for a Branch.
   * @when The draft is compared with it.
   * @then The moved one counts as already there once, and the namesake does not.
   */
  it("finds what is already there by names and coverage", () => {
    const entries = draftEntries(
      [
        holiday("first", "Eid", "2027-03-09"),
        holiday("second", "Eid", "2027-05-16"),
        holiday("day", "Day", "2027-07-26"),
      ],
      2028,
    );
    const there = alreadyThere(entries, [
      holiday("moved", "Eid", "2028-05-05"),
      { ...holiday("other", "Day", "2028-07-26"), wholeCompany: false, branches: [branch("a")] },
    ]);

    expect([...there]).toEqual(["second"]);
  });

  /**
   * @given An entry whose date has passed, and entries at the ends of the year.
   * @when They are read and stepped by a day.
   * @then The past one waits to be moved, and no step leaves the year or goes before today.
   */
  it("marks the past and steps within the year", () => {
    const [entry] = draftEntries([holiday("new", "New Year", "2027-01-01")], 2028);

    expect(entryState(entry!, new Set(), "2028-02-01")).toBe("past");
    expect(entryState({ ...entry!, startsOn: "2028-02-01" }, new Set(), "2028-02-01")).toBe("open");
    expect(stepped(entry!, -1, "2027-04-20")).toBeNull();
    expect(stepped(entry!, 1, "2027-04-20")?.startsOn).toBe("2028-01-02");
    expect(stepped({ ...entry!, startsOn: "2028-12-31" }, 1, "2027-04-20")).toBeNull();
    expect(stepped({ ...entry!, startsOn: "2028-02-01" }, -1, "2028-02-01")).toBeNull();
  });
});
