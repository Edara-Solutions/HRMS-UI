import { describe, expect, it } from "bun:test";

import {
  dayBars,
  dayMinutes,
  draftProblems,
  draftToDays,
  groupDays,
  newShiftDraft,
  readRefusedFields,
  type ShiftDay,
  summarizeWeek,
  weekProblems,
} from "./shift-week";

const off: ShiftDay = { kind: "off" };
const work = (...periods: Array<[string, string]>): ShiftDay => ({
  kind: "onsite",
  periods: periods.map(([start, end]) => ({ start, end })),
});
/** A week that is off except for the days given by their index, Sunday being 0. */
const week = (days: Record<number, ShiftDay>) =>
  Array.from({ length: 7 }, (_, index) => days[index] ?? off);

describe("Shift week rules", () => {
  /**
   * @given An untouched new Shift.
   * @when Its days are read.
   * @then Sunday to Thursday are onsite 09:00 to 17:00 and the rest are off.
   */
  it("starts with a normal week", () => {
    const normal = work(["09:00", "17:00"]);

    expect(draftToDays(newShiftDraft())).toEqual([
      normal,
      normal,
      normal,
      normal,
      normal,
      off,
      off,
    ]);
  });

  /**
   * @given A day with hours of its own among days following the usual hours.
   * @when The usual hours change.
   * @then Only the following days change.
   */
  it("changes only the days that follow the usual hours", () => {
    const draft = newShiftDraft();
    draft.days[1] = { off: false, place: "remote", own: [{ start: "10:00", end: "14:00" }] };

    const days = draftToDays({ ...draft, usual: [{ start: "08:00", end: "16:00" }] });

    expect(days[0]).toEqual(work(["08:00", "16:00"]));
    expect(days[1]).toEqual({ kind: "remote", periods: [{ start: "10:00", end: "14:00" }] });
    expect(days[5]).toEqual(off);
  });

  /**
   * @given Days with a normal, a split and a night period.
   * @when Their length and the week summary are counted.
   * @then A night counts past midnight and the summary counts working and off days.
   */
  it("counts hours, working days and days off", () => {
    const days = week({
      0: work(["09:00", "17:00"]),
      1: work(["09:00", "13:00"], ["18:00", "21:30"]),
      2: work(["22:00", "06:00"]),
    });

    expect(days.map(dayMinutes)).toEqual([480, 450, 480, 0, 0, 0, 0]);
    expect(summarizeWeek(days)).toEqual({ minutes: 1410, working: 3, off: 4 });
  });

  /**
   * @given A night starting on Saturday.
   * @when The bars of Saturday and Sunday are laid out.
   * @then The night continues at the start of Sunday.
   */
  it("carries a Saturday night into Sunday", () => {
    const days = week({ 6: work(["18:00", "06:00"]) });

    expect(dayBars(days, 6)).toEqual([{ start: 75, width: 25, kind: "onsite", carried: false }]);
    expect(dayBars(days, 0)).toEqual([{ start: 0, width: 25, kind: "onsite", carried: true }]);
  });

  /**
   * @given Weeks breaking one rule each.
   * @when They are checked.
   * @then Each problem names its day and what is wrong.
   */
  it("finds problems day by day", () => {
    const of = (days: ShiftDay[]) => weekProblems(days).days;

    expect(weekProblems(week({}))).toEqual({ noWork: true, days: [] });
    expect(of(week({ 1: work(["", "17:00"]) }))).toEqual([{ code: "missing", day: 1 }]);
    expect(of(week({ 1: work(["09:00", "09:00"]) }))).toEqual([{ code: "same", day: 1 }]);
    expect(of(week({ 2: work(["20:00", "02:00"], ["03:00", "05:00"]) }))).toEqual([
      { code: "firstPastMidnight", day: 2 },
    ]);
    expect(of(week({ 2: work(["09:00", "13:00"], ["12:00", "15:00"]) }))).toEqual([
      { code: "overlap", day: 2 },
    ]);
    expect(of(week({ 6: work(["22:00", "10:00"]), 0: work(["09:00", "17:00"]) }))).toEqual([
      { code: "night", day: 6 },
    ]);
  });

  /**
   * @given Usual hours that run into the next morning, and one day with hours of its own.
   * @when The form is checked.
   * @then The usual hours are at fault once, and the clash with the other day stays with its day.
   */
  it("tells a fault of the usual hours once", () => {
    const draft = newShiftDraft();
    draft.usual = [{ start: "10:00", end: "09:30" }];
    draft.days = draft.days.map((day, index) =>
      index === 4
        ? { ...day, own: [{ start: "09:00", end: "17:00" }] }
        : { ...day, off: index !== 3 },
    );

    expect(draftProblems(draft)).toEqual({
      noWork: false,
      usual: null,
      days: [{ code: "night", day: 3 }],
    });
    draft.usual = [{ start: "10:00", end: "10:00" }];
    expect(draftProblems(draft)).toEqual({ noWork: false, usual: "same", days: [] });
  });

  /**
   * @given A night that ends exactly when the next day starts, and a second period from the first's end.
   * @when The week is checked.
   * @then Nothing is wrong.
   */
  it("allows periods that only touch", () => {
    const days = week({
      0: work(["22:00", "09:00"]),
      1: work(["09:00", "13:00"], ["13:00", "00:00"]),
    });

    expect(weekProblems(days)).toEqual({ noWork: false, days: [] });
  });

  /**
   * @given Runs of equal days, one wrapping from Saturday into Sunday.
   * @when The days are grouped for a sentence.
   * @then Each run is named once, and off days are left out.
   */
  it("groups equal neighbouring days", () => {
    const early = work(["08:00", "12:00"]);
    const days = week({ 6: early, 0: early, 2: work(["09:00", "17:00"]) });

    expect(groupDays(days).map(({ from, to }) => [from, to])).toEqual([
      [2, 2],
      [6, 0],
    ]);
  });

  /**
   * @given Field paths from a refusal.
   * @when They are read.
   * @then The name, the days and the week as a whole are told apart.
   */
  it("reads the fields a refusal is about", () => {
    expect(readRefusedFields(["name", "days/2/periods/1", "/days/4/periods", "days"])).toEqual({
      name: true,
      days: [2, 4],
      week: true,
    });
  });
});
