import { describe, expect, it } from "bun:test";

import {
  cycleProblems,
  dayBars,
  dayMinutes,
  draftProblems,
  draftToDays,
  endsAtMidnight,
  endsNextDay,
  groupDays,
  newShiftDraft,
  readRefusedFields,
  type ShiftDay,
  type ShiftDraft,
  summarizeDays,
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
   * @reviewed e3e93345e58beee07a68aedb
   */
  it("changes only the days that follow the usual hours", () => {
    const draft = newShiftDraft();
    draft.week[1] = { off: false, place: "remote", hours: [{ start: "10:00", end: "14:00" }] };

    const days = draftToDays({ ...draft, usual: [{ start: "08:00", end: "16:00" }] });

    expect(days[0]).toEqual(work(["08:00", "16:00"]));
    expect(days[1]).toEqual({ kind: "remote", periods: [{ start: "10:00", end: "14:00" }] });
    expect(days[5]).toEqual(off);
  });

  /**
   * @given Days with a normal, a split and a night period.
   * @when Their length and the week summary are counted.
   * @then A night counts past midnight and the summary counts working and off days.
   * @reviewed a8d5e6fd721ed7bda2e97390
   */
  it("counts hours, working days and days off", () => {
    const days = week({
      0: work(["09:00", "17:00"]),
      1: work(["09:00", "13:00"], ["18:00", "21:30"]),
      2: work(["22:00", "06:00"]),
    });

    expect(days.map(dayMinutes)).toEqual([480, 450, 480, 0, 0, 0, 0]);
    expect(summarizeDays(days)).toEqual({ minutes: 1410, working: 3, off: 4 });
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
   * @reviewed 36b592d2587f300188cceacf
   */
  it("finds problems day by day", () => {
    const of = (days: ShiftDay[]) => cycleProblems(days).days;

    expect(cycleProblems(week({}))).toEqual({ noWork: true, days: [] });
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
   * @reviewed df622da3103d57db8bf5de7a
   */
  it("tells a fault of the usual hours once", () => {
    const draft = newShiftDraft();
    draft.usual = [{ start: "10:00", end: "09:30" }];
    draft.week = draft.week.map((day, index) =>
      index === 4
        ? { ...day, hours: [{ start: "09:00", end: "17:00" }] }
        : { ...day, off: index !== 3 },
    );

    expect(draftProblems(draft)).toEqual({
      badTotal: false,
      badCount: { on: false, nights: false, off: false },
      countsFit: true,
      noWork: false,
      usual: null,
      night: null,
      days: [{ code: "night", day: 3 }],
      hoursFit: false,
    });
    draft.usual = [{ start: "10:00", end: "10:00" }];
    expect(draftProblems(draft)).toMatchObject({ usual: { code: "same" }, days: [] });
  });

  /**
   * @given A night that ends exactly when the next day starts, and a second period from the first's end.
   * @when The week is checked.
   * @then Nothing is wrong.
   * @reviewed e8bda4f53b2c02ea231634a3
   */
  it("allows periods that only touch", () => {
    const days = week({
      0: work(["22:00", "09:00"]),
      1: work(["09:00", "13:00"], ["13:00", "00:00"]),
    });

    expect(cycleProblems(days)).toEqual({ noWork: false, days: [] });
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
   * @then The two names, the days and the week as a whole are told apart.
   * @reviewed c1805bd161f871a504af4539
   */
  it("reads the fields a refusal is about", () => {
    expect(
      readRefusedFields(["name", "/secondName", "days/2/periods/1", "/days/4/periods", "days"]),
    ).toEqual({
      name: true,
      secondName: true,
      startsOn: false,
      endsOn: false,
      days: [2, 4],
      week: true,
    });
  });
});

describe("Rotation rules", () => {
  const rotation = (on: string, off: string) => {
    const draft = newShiftDraft();
    draft.repeats = "rotation";
    draft.pattern = { on, nights: "0", off };
    return draft;
  };
  const kinds = (draft: ShiftDraft) => draftToDays(draft).map((day) => day.kind);

  /**
   * @given A pattern of 4 days on and 2 off.
   * @when The days are read.
   * @then Six days come out, the first four working the usual hours.
   * @reviewed 34c467fcc6a73c086be1913f
   */
  it("builds the days from days on and days off", () => {
    const normal = work(["09:00", "17:00"]);

    expect(draftToDays(rotation("4", "2"))).toEqual([normal, normal, normal, normal, off, off]);
  });

  /**
   * @given Counts typed in Arabic-Indic digits, and text that is not a whole number.
   * @when They are read.
   * @then The digits count, and anything else is a problem of its box and makes no days.
   */
  it("reads whole numbers in either digits and nothing else", () => {
    expect(kinds(rotation("\u0662", "\u06F1"))).toEqual(["onsite", "onsite", "off"]);
    for (const text of ["", " ", "-1", "1.5", "1e1", "four"]) {
      expect(draftToDays(rotation(text, "2"))).toEqual([]);
      expect(draftProblems(rotation(text, "2"))).toMatchObject({
        badCount: { on: true, off: false },
        badTotal: false,
        noWork: false,
      });
    }
  });

  /**
   * @given Patterns of no days, of 57 and of 56.
   * @when They are checked.
   * @then Only 1 to 56 days make a cycle, and a bad total is the one thing said.
   */
  it("allows 1 to 56 days", () => {
    for (const draft of [rotation("0", "0"), rotation("30", "27")]) {
      expect(draftToDays(draft)).toEqual([]);
      expect(draftProblems(draft)).toMatchObject({ badTotal: true, noWork: false, days: [] });
    }
    expect(draftToDays(rotation("28", "28"))).toHaveLength(56);
    expect(draftProblems(rotation("0", "3")).noWork).toBe(true);
  });

  /**
   * @given A day switched off by hand among the days on.
   * @when The pattern shrinks past it and grows again.
   * @then It is still off, and the other days follow the pattern.
   */
  it("keeps a day set by hand on its number", () => {
    const draft = rotation("4", "2");
    draft.cycle[2] = { off: true, place: "onsite", hours: "usual" };

    draft.pattern = { on: "1", nights: "0", off: "0" };
    expect(kinds(draft)).toEqual(["onsite"]);
    draft.pattern = { on: "5", nights: "0", off: "1" };

    expect(kinds(draft)).toEqual(["onsite", "onsite", "off", "onsite", "onsite", "off"]);
  });

  /**
   * @given Cycles whose last day runs into the next morning.
   * @when They are checked.
   * @then The last day is followed by the first, and a cycle of one day follows itself.
   * @reviewed d7c60a356820376da182fb30
   */
  it("follows the last day with the first", () => {
    const late = work(["20:00", "10:00"]);
    const own = work(["09:00", "12:00"], ["20:00", "10:00"]);

    expect(cycleProblems([work(["09:00", "17:00"]), late]).days).toEqual([
      { code: "night", day: 1 },
    ]);
    expect(cycleProblems([own]).days).toEqual([{ code: "night", day: 0 }]);
    expect(cycleProblems([late]).days).toEqual([]);
  });
});

describe("Days and nights", () => {
  const mixed = () => {
    const draft = newShiftDraft();
    draft.repeats = "rotation";
    draft.pattern = { on: "2", nights: "2", off: "4" };
    draft.usual = [{ start: "07:00", end: "19:00" }];
    return draft;
  };

  /**
   * @given 2 days, 2 nights and 4 off.
   * @when The days are read.
   * @then Days take the day hours, nights the night hours and the rest are off.
   */
  it("gives nights the night hours", () => {
    const day = work(["07:00", "19:00"]);
    const night = work(["19:00", "07:00"]);

    expect(draftToDays(mixed())).toEqual([day, day, night, night, off, off, off, off]);
    expect(
      draftProblems({ ...mixed(), pattern: { on: "30", nights: "20", off: "7" } }),
    ).toMatchObject({ badTotal: true });
  });

  /**
   * @given Periods ending at midnight, after it and before it.
   * @when They are read.
   * @then Only an end after midnight is on the next day, and the bar stops at midnight.
   */
  it("takes an end at midnight as the same day", () => {
    const evening = { start: "16:00", end: "00:00" };

    expect([endsNextDay(evening), endsAtMidnight(evening)]).toEqual([false, true]);
    expect(endsNextDay({ start: "22:00", end: "00:01" })).toBe(true);
    const days = week({ 1: work(["16:00", "00:00"]), 2: work(["00:00", "08:00"]) });
    expect(dayBars(days, 1)).toEqual([
      expect.objectContaining({ carried: false, width: (8 / 24) * 100 }),
    ]);
    expect(dayBars(days, 2)).toHaveLength(1);
    expect(cycleProblems(days).days).toEqual([]);
  });

  /**
   * @given A cycle ending in a night, and a first day with hours of its own.
   * @when The day starts before the night ends, and then at the same minute.
   * @then The first is refused at the night, and the second is allowed.
   */
  it("checks the last night against the first day", () => {
    const draft = mixed();
    draft.pattern = { on: "1", nights: "1", off: "0" };
    draft.cycle[0] = { off: false, place: "onsite", hours: [{ start: "06:59", end: "15:00" }] };

    expect(draftProblems(draft)).toMatchObject({ night: null, days: [{ code: "night", day: 1 }] });
    draft.cycle[0] = { off: false, place: "onsite", hours: [{ start: "07:00", end: "15:00" }] };
    expect(draftProblems(draft).days).toEqual([]);
  });

  /**
   * @given Night hours that are not whole.
   * @when The form is checked.
   * @then The night hours are at fault once and the day hours are not.
   */
  it("tells a fault of the night hours once", () => {
    const draft = mixed();
    draft.night = [{ start: "19:00", end: "19:00" }];

    expect(draftProblems(draft)).toMatchObject({ usual: null, night: { code: "same" }, days: [] });
  });

  /**
   * @given Usual hours that clash only from the last day of a cycle into the first.
   * @when The form is checked.
   * @then They are at fault once, and no single day is.
   */
  it("follows the last day with the first for the usual hours", () => {
    const draft = newShiftDraft();
    draft.repeats = "rotation";
    draft.pattern = { on: "1", nights: "0", off: "2" };
    draft.cycle[2] = { off: false, place: "onsite", hours: "usual" };
    draft.usual = [
      { start: "09:00", end: "12:00" },
      { start: "20:00", end: "10:00" },
    ];

    expect(draftProblems(draft)).toMatchObject({ usual: { code: "night", day: 2 }, days: [] });
  });
});
