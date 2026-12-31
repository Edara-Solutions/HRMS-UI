import { describe, expect, it } from "bun:test";

import {
  bodyOf,
  draftOf,
  isCorrection,
  isSameDraft,
  isUnsaved,
  newDraft,
  problemsOf,
} from "./holiday-form";

const stored = {
  name: "Eid al-Adha",
  secondName: "عيد الأضحى",
  startsOn: "2027-05-16",
  endsOn: "2027-05-19",
  wholeCompany: true,
  branches: [],
};
const today = "2027-04-20";

describe("Holiday form values", () => {
  /**
   * @given A new Holiday with nothing filled in, one in one language twice, and a bad range.
   * @when The draft is checked.
   * @then Each problem is named on its own field.
   */
  it("names what is missing or wrong", () => {
    const empty = newDraft();
    expect(problemsOf(empty, today)).toEqual({
      name: "required",
      startsOn: "required",
      endsOn: "required",
    });
    const wrong = {
      ...draftOf(stored),
      secondName: "Feast",
      startsOn: "2027-05-19",
      endsOn: "2027-05-16",
      wholeCompany: false,
    };
    expect(problemsOf(wrong, today)).toEqual({
      secondName: "language",
      endsOn: "before",
      branches: "required",
    });
  });

  /**
   * @given A start before today, and a Holiday of more than 366 days.
   * @when The draft is checked.
   * @then Both are refused before being sent.
   */
  it("refuses a start in the past and more than 366 days", () => {
    expect(problemsOf({ ...draftOf(stored), startsOn: "2027-04-19" }, today)).toEqual({
      startsOn: "past",
    });
    expect(problemsOf({ ...draftOf(stored), endsOn: "2028-05-16" }, today)).toEqual({
      endsOn: "long",
    });
  });

  /**
   * @given A Holiday that has started.
   * @when Its last day is changed to today or earlier.
   * @then Only an end before today is refused; its old start is not.
   */
  it("lets a running Holiday end today or later", () => {
    const running = { ...draftOf(stored), startsOn: "2027-04-19", endsOn: "2027-04-20" };

    expect(problemsOf(running, today, true)).toEqual({});
    expect(problemsOf({ ...running, endsOn: "2027-04-19" }, today, true)).toEqual({
      endsOn: "past",
    });
  });

  /**
   * @given A draft for chosen Branches with spaces around its names.
   * @when It is sent.
   * @then The whole Holiday goes, trimmed, with no second name as null.
   */
  it("sends the whole Holiday", () => {
    const draft = {
      ...newDraft({ startsOn: "2027-09-06", endsOn: "2027-09-09" }),
      name: "  Retreat ",
      wholeCompany: false,
      branches: ["b"],
    };

    expect(bodyOf(draft)).toEqual({
      name: "Retreat",
      secondName: null,
      startsOn: "2027-09-06",
      endsOn: "2027-09-09",
      wholeCompany: false,
      branchPublicIds: ["b"],
    });
    expect(bodyOf({ ...draft, wholeCompany: true })).not.toHaveProperty("branchPublicIds");
  });

  /**
   * @given A draft that differs only in spaces or in the order of its Branches, or in a day.
   * @when It is compared with what was opened.
   * @then Only the different day counts as a change.
   */
  it("tells a real change from none", () => {
    const opened = { ...draftOf(stored), wholeCompany: false, branches: ["a", "b"] };

    expect(isSameDraft({ ...opened, name: " Eid al-Adha ", branches: ["b", "a"] }, opened)).toBe(
      true,
    );
    expect(isSameDraft({ ...opened, endsOn: "2027-05-20" }, opened)).toBe(false);
  });

  /**
   * @given Drafts of new, coming, running and past Holidays.
   * @when Each is checked for whether saving it changes a day before today.
   * @then Only those that do are corrections.
   */
  it("tells a correction from an ordinary change", () => {
    const coming = draftOf(stored);
    const running = { ...coming, startsOn: "2027-04-19", endsOn: "2027-04-21" };
    const past = { ...coming, startsOn: "2027-01-10", endsOn: "2027-01-11" };

    expect(isCorrection({ ...newDraft(), startsOn: "2027-04-20" }, null, today)).toBe(false);
    expect(isCorrection({ ...newDraft(), startsOn: "2027-04-19" }, null, today)).toBe(true);
    expect(isCorrection({ ...coming, startsOn: "2027-05-01" }, coming, today)).toBe(false);
    expect(isCorrection({ ...coming, startsOn: "2027-04-01" }, coming, today)).toBe(true);
    expect(isCorrection({ ...running, endsOn: "2027-04-25" }, running, today)).toBe(false);
    expect(isCorrection({ ...running, endsOn: "2027-04-19" }, running, today)).toBe(true);
    expect(isCorrection({ ...running, name: "Feast" }, running, today)).toBe(true);
    expect(isCorrection(running, running, today)).toBe(false);
    expect(isCorrection(past, past, today)).toBe(true);
  });

  /**
   * @given A draft in the past, by someone who may correct.
   * @when It is checked, and a reason alone is typed on a stored Holiday.
   * @then The past dates are no problem and the reason counts as unsaved.
   */
  it("allows past days to those who correct", () => {
    const past = { ...draftOf(stored), startsOn: "2027-01-10", endsOn: "2027-01-11" };

    expect(problemsOf(past, today, false, true)).toEqual({});
    expect(isUnsaved({ ...past, reason: "Wrong day" }, past)).toBe(true);
  });
});
