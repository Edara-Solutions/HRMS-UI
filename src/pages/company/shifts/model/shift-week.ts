import type { companyOrganizationOperations, OperationResult } from "@/shared/api";

import { minuteOfDay, MINUTES_PER_DAY, span } from "./time";

/**
 * The rules of a Shift's days: a week of seven, Sunday first, or a Rotation's cycle of 1 to 56. A
 * period ending earlier than it starts ends on the next day, unless it ends at midnight, and
 * belongs to the day it starts. A night is a day whose last period ends the next day.
 */
type SavedShift = OperationResult<typeof companyOrganizationOperations.shift>;

export type Repeats = SavedShift["repeats"];
export type ShiftDay = SavedShift["days"][number];
export type DayKind = ShiftDay["kind"];
export type WorkKind = Exclude<DayKind, "off">;
/** Wall-clock "HH:mm"; in the form, empty while a time is missing. */
export type Period = Extract<ShiftDay, { periods: unknown }>["periods"][number];

/** A set of hours typed once for many days. */
type SharedHours = "usual" | "night";
/** The hours a day works: a shared set, or its own. */
export type Hours = SharedHours | Period[];

/** What a day of the form is, whole. A day switched off keeps its place and hours. */
export interface DraftDay {
  off: boolean;
  place: WorkKind;
  hours: Hours;
}

/** A Rotation's days, then nights, then days off, as typed. */
export interface Pattern {
  on: string;
  nights: string;
  off: string;
}

export interface ShiftDraft {
  usual: Period[];
  /** What a Rotation's nights work. */
  night: Period[];
  repeats: Repeats;
  week: DraftDay[];
  /**
   * The days of a Rotation set by hand, `null` while a day follows the pattern. It has every day a
   * cycle may have, so that none is forgotten while its length is typed.
   */
  cycle: Array<DraftDay | null>;
  pattern: Pattern;
  worksOnHolidays: boolean;
}

export const ROTATION_DAY_LIMIT = 56;
/** A cycle longer than this scrolls in its own area and is counted in words in the list. */
export const LONG_CYCLE_DAYS = 14;
const START_USUAL: Period = { start: "09:00", end: "17:00" };
const START_NIGHT: Period = { start: "19:00", end: "07:00" };
/** The hours offered in one press. */
export const DAY_HOURS: Period = START_USUAL;
export const NIGHT_HOURS: Period = { start: "22:00", end: "06:00" };

export interface RotationPreset {
  on: number;
  nights: number;
  off: number;
  /** Day hours set with the pattern, over hours nobody has changed. */
  usual?: Period;
}

export const ROTATION_PRESETS: readonly RotationPreset[] = [
  { on: 4, nights: 0, off: 2 },
  { on: 5, nights: 0, off: 2 },
  { on: 6, nights: 0, off: 1 },
  { on: 2, nights: 2, off: 4, usual: { start: "07:00", end: "19:00" } },
];

export const isOnly = (periods: Period[], { start, end }: Period) =>
  periods.length === 1 && periods[0]?.start === start && periods[0].end === end;

export function applyPreset(draft: ShiftDraft, { on, nights, off, usual }: RotationPreset) {
  const pattern = { on: String(on), nights: String(nights), off: String(off) };
  const replaced = usual && isOnly(draft.usual, START_USUAL);
  return { ...draft, pattern, usual: replaced ? [{ ...usual }] : draft.usual };
}

/** Sunday first. */
export const WEEK_DAYS = [0, 1, 2, 3, 4, 5, 6] as const;
export const SECOND_PERIOD: Period = { start: "18:00", end: "21:00" };

/** A whole number typed in Western or Arabic-Indic digits, else `null`. */
export function parseCount(text: string): number | null {
  const western = text
    .trim()
    .replace(/[\u0660-\u0669\u06F0-\u06F9]/g, (digit) => String(digit.charCodeAt(0) % 16));
  return /^\d+$/.test(western) ? Number(western) : null;
}

function readPattern(pattern: Pattern) {
  const on = parseCount(pattern.on);
  const nights = parseCount(pattern.nights);
  const off = parseCount(pattern.off);
  return { on, nights, off, length: (on ?? 0) + (nights ?? 0) + (off ?? 0) };
}

interface FollowingDay extends DraftDay {
  hours: SharedHours;
}

/** What a day is while nobody has set it: in a week the usual hours, on or off as chosen. */
function followedDay({ repeats, pattern, week }: ShiftDraft, index: number): FollowingDay {
  if (repeats === "week")
    return { off: week[index]?.off ?? false, place: "onsite", hours: "usual" };
  const { on, nights } = readPattern(pattern);
  const firstNight = on ?? 0;
  const firstOff = firstNight + (nights ?? 0);
  const night = index >= firstNight && index < firstOff;
  return { off: index >= firstOff, place: "onsite", hours: night ? "night" : "usual" };
}

export const periodsFor = (draft: ShiftDraft, hours: Hours): Period[] =>
  Array.isArray(hours) ? hours : draft[hours];

/** Whether a day has other hours than the set it would follow. */
export const hasOwnHours = (draft: ShiftDraft, index: number, hours: Hours) =>
  hours !== followedDay(draft, index).hours;

const samePeriods = (a: Period[], b: Period[]) => JSON.stringify(a) === JSON.stringify(b);

/**
 * Changes one day, taking the rest from what it shows. A day left as its pattern and hours say,
 * also by typing those hours back, follows them again.
 */
export function editDay(draft: ShiftDraft, index: number, patch: Partial<DraftDay>): ShiftDraft {
  const shown = draftDays(draft)[index];
  if (!shown) return draft;
  const follows = followedDay(draft, index);
  const next = { ...shown, ...patch };
  if (Array.isArray(next.hours) && samePeriods(next.hours, draft[follows.hours]))
    next.hours = follows.hours;
  if (draft.repeats === "week")
    return { ...draft, week: draft.week.map((day, at) => (at === index ? next : day)) };
  const followsAgain =
    next.off === follows.off &&
    (next.off || (next.place === follows.place && next.hours === follows.hours));
  const kept = followsAgain ? null : next;
  return { ...draft, cycle: draft.cycle.map((day, at) => (at === index ? kept : day)) };
}

const newDay = (off: boolean): DraftDay => ({ off, place: "onsite", hours: "usual" });

/** A Rotation's days with nothing set by hand. */
export const newCycle = (): Array<DraftDay | null> =>
  Array.from({ length: ROTATION_DAY_LIMIT }, () => null);

/** A normal week: Sunday to Thursday, 09:00 to 17:00, onsite. A Rotation starts as 4 on 2 off. */
export function newShiftDraft(): ShiftDraft {
  return {
    usual: [{ ...START_USUAL }],
    night: [{ ...START_NIGHT }],
    repeats: "week",
    week: WEEK_DAYS.map((day) => newDay(day >= 5)),
    cycle: newCycle(),
    pattern: { on: "4", nights: "0", off: "2" },
    worksOnHolidays: false,
  };
}

/** What keeps a Rotation's counts from making a cycle. */
function countProblems({ repeats, pattern }: ShiftDraft) {
  const rotation = repeats === "rotation";
  const { on, nights, off, length } = readPattern(pattern);
  const badCount = {
    on: rotation && on === null,
    nights: rotation && nights === null,
    off: rotation && off === null,
  };
  const unread = Object.values(badCount).some(Boolean);
  const badTotal = rotation && !unread && (length < 1 || length > ROTATION_DAY_LIMIT);
  return { badCount, badTotal, countsFit: !unread && !badTotal, length };
}

/** The days of the kind of Shift being made; none while a Rotation's counts make no cycle. */
export function draftDays(draft: ShiftDraft): DraftDay[] {
  const { countsFit, length } = countProblems(draft);
  if (!countsFit) return [];
  if (draft.repeats === "week") return draft.week;
  return draft.cycle.slice(0, length).map((day, index) => day ?? followedDay(draft, index));
}

/** Whether the night hours are wanted: by the pattern, or by a day set by hand that works them. */
export const worksNights = (draft: ShiftDraft) =>
  draft.repeats === "rotation" &&
  ((readPattern(draft.pattern).nights ?? 0) > 0 ||
    draftDays(draft).some((day) => !day.off && day.hours === "night"));

/** How many days of a Rotation are set by hand. */
export function changedByHand(draft: ShiftDraft): number {
  if (draft.repeats === "week") return 0;
  const { countsFit, length } = countProblems(draft);
  return countsFit ? draft.cycle.slice(0, length).filter(Boolean).length : 0;
}

export function draftToDays(draft: ShiftDraft): ShiftDay[] {
  return draftDays(draft).map(({ off, place, hours }) =>
    off ? { kind: "off" } : { kind: place, periods: periodsFor(draft, hours) },
  );
}

const periodsOf = (day: ShiftDay): Period[] => (day.kind === "off" ? [] : day.periods);

/** Midnight closes the day it starts in. */
export const endsAtMidnight = ({ start, end }: Period) =>
  end === "00:00" && start !== "" && start !== end;

export const endsNextDay = ({ start, end }: Period) =>
  start !== "" && end !== "" && end < start && end !== "00:00";

export function isNight(day: ShiftDay): boolean {
  const last = periodsOf(day).at(-1);
  return last !== undefined && endsNextDay(last);
}

export function dayMinutes(day: ShiftDay): number {
  return periodsOf(day).reduce((total, period) => {
    const range = span(period);
    return range ? total + range.to - range.from : total;
  }, 0);
}

export function summarizeDays(days: ShiftDay[]) {
  const working = days.filter((day) => day.kind !== "off").length;
  return {
    minutes: days.reduce((total, day) => total + dayMinutes(day), 0),
    working,
    off: days.length - working,
  };
}

export interface DayBar {
  /** Percent of the day. */
  start: number;
  width: number;
  kind: WorkKind;
  /** The end of the day before, running past midnight. */
  carried: boolean;
}

/** What one day's 24-hour track shows. */
export function dayBars(days: ShiftDay[], index: number): DayBar[] {
  const bars: DayBar[] = [];
  function add(day: ShiftDay | undefined, carried: boolean) {
    if (!day || day.kind === "off") return;
    const offset = carried ? MINUTES_PER_DAY : 0;
    for (const period of day.periods) {
      const range = span(period);
      if (!range) continue;
      const from = Math.max(0, range.from - offset);
      const to = Math.min(MINUTES_PER_DAY, range.to - offset);
      if (to > from)
        bars.push({
          start: (from / MINUTES_PER_DAY) * 100,
          width: ((to - from) / MINUTES_PER_DAY) * 100,
          kind: day.kind,
          carried,
        });
    }
  }
  add(days.at(index - 1), true);
  add(days[index], false);
  return bars;
}

export type DayProblemCode = "missing" | "same" | "firstPastMidnight" | "overlap" | "night";

export interface DayProblem {
  day: number;
  code: DayProblemCode;
}

function dayProblem(days: ShiftDay[], index: number): DayProblemCode | null {
  const day = days[index];
  if (!day || day.kind === "off") return null;
  if (day.periods.some(({ start, end }) => !start || !end)) return "missing";
  if (day.periods.some(({ start, end }) => start === end)) return "same";
  const [first, second] = day.periods.map(span);
  if (first && second) {
    if (first.to > MINUTES_PER_DAY) return "firstPastMidnight";
    if (second.from < first.to) return "overlap";
  }
  // The days repeat, so the last is followed by the first; a cycle of one follows itself.
  if (nightRunsInto(day, days[(index + 1) % days.length])) return "night";
  return null;
}

/** Whether a day's last period is still running when the next day's first one starts. */
export function nightRunsInto(day: ShiftDay | undefined, next: ShiftDay | undefined): boolean {
  const last = day && periodsOf(day).at(-1);
  const ending = last && span(last);
  const start = next && periodsOf(next)[0]?.start;
  return !!ending && !!start && ending.to > MINUTES_PER_DAY + minuteOfDay(start);
}

export function cycleProblems(days: ShiftDay[]): { noWork: boolean; days: DayProblem[] } {
  return {
    noWork: days.every((day) => day.kind === "off"),
    days: days.flatMap((_, day) => {
      const code = dayProblem(days, day);
      return code ? [{ day, code }] : [];
    }),
  };
}

/** The form's problems, with a fault of the hours many days follow told once, not for each. */
export function draftProblems(draft: ShiftDraft) {
  const { badCount, badTotal, countsFit } = countProblems(draft);
  const { noWork, days } = cycleProblems(draftToDays(draft));
  const rows = draftDays(draft);
  const follows = (index: number) => {
    const day = rows[index % rows.length];
    return day && !day.off && !Array.isArray(day.hours) ? day.hours : null;
  };
  // A night is the fault of one set of hours only when the day it runs into follows it too.
  const faultOf = ({ day, code }: DayProblem) =>
    code !== "night" || follows(day) === follows(day + 1) ? follows(day) : null;
  const told = (hours: SharedHours) => days.find((problem) => faultOf(problem) === hours) ?? null;
  return {
    badCount,
    badTotal,
    countsFit,
    noWork: countsFit && noWork,
    usual: told("usual"),
    night: told("night"),
    days: days.filter((problem) => faultOf(problem) === null),
    /** The hours are whole and do not run into each other; every fault is one of `days`. */
    hoursFit: countsFit && days.length === 0,
  };
}

export interface DayGroup {
  from: number;
  to: number;
  day: Exclude<ShiftDay, { kind: "off" }>;
}

const sameDay = (a: ShiftDay, b: ShiftDay) =>
  a.kind === b.kind && JSON.stringify(periodsOf(a)) === JSON.stringify(periodsOf(b));

/** Runs of equal working days, such as Saturday to Thursday. */
export function groupDays(days: ShiftDay[]): DayGroup[] {
  // Start where a run starts, so that one crossing Saturday night is not cut in two.
  const first = Math.max(
    0,
    days.findIndex((day, index) => !sameDay(day, days.at(index - 1) ?? day)),
  );
  const groups: DayGroup[] = [];
  for (let step = 0; step < days.length; step += 1) {
    const index = (first + step) % days.length;
    const day = days[index];
    if (!day || day.kind === "off") continue;
    const last = groups.at(-1);
    if (last && sameDay(last.day, day) && (last.to + 1) % days.length === index) last.to = index;
    else groups.push({ from: index, to: index, day });
  }
  return groups;
}

/** Which parts of a refused Shift its field paths, such as `days/2/periods/1`, are about. */
export function readRefusedFields(paths: readonly string[]) {
  const fields = paths.map((path) => path.replace(/^\//, "").split("/"));
  const about = (name: string) => fields.some(([field]) => field === name);
  return {
    name: about("name"),
    secondName: about("secondName"),
    startsOn: about("startsOn"),
    endsOn: about("endsOn"),
    days: [
      ...new Set(
        fields.flatMap(([field, day]) =>
          field === "days" && day !== undefined ? [Number(day)] : [],
        ),
      ),
    ],
    week: fields.some(([field, day]) => field === "days" && day === undefined),
  };
}
