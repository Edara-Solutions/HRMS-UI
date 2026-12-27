import type { companyOrganizationOperations, OperationResult } from "@/shared/api";

/**
 * The rules of a weekly Shift's days: seven of them, Sunday first. A period ending earlier than
 * it starts ends on the next day and belongs to the day it starts.
 */
type SavedShift = OperationResult<typeof companyOrganizationOperations.shift>;

export type Repeats = SavedShift["repeats"];
export type ShiftDay = SavedShift["days"][number];
export type DayKind = ShiftDay["kind"];
export type WorkKind = Exclude<DayKind, "off">;
/** Wall-clock "HH:mm"; in the form, empty while a time is missing. */
export type Period = Extract<ShiftDay, { periods: unknown }>["periods"][number];

/** A day in the form. A day switched off keeps its place and hours for when it is back on. */
export interface DraftDay {
  off: boolean;
  place: WorkKind;
  /** `null` while the day follows the usual hours. */
  own: Period[] | null;
}

export interface ShiftDraft {
  name: string;
  usual: Period[];
  days: DraftDay[];
  worksOnHolidays: boolean;
}

/** Sunday first. */
export const WEEK_DAYS = [0, 1, 2, 3, 4, 5, 6] as const;
export const SECOND_PERIOD: Period = { start: "18:00", end: "21:00" };

const MINUTES_PER_DAY = 24 * 60;

/** A normal week: Sunday to Thursday, 09:00 to 17:00, onsite. */
export function newShiftDraft(): ShiftDraft {
  return {
    name: "",
    usual: [{ start: "09:00", end: "17:00" }],
    days: WEEK_DAYS.map((day) => ({ off: day >= 5, place: "onsite", own: null })),
    worksOnHolidays: false,
  };
}

export function draftToDays({ usual, days }: ShiftDraft): ShiftDay[] {
  return days.map(({ off, place, own }) =>
    off ? { kind: "off" } : { kind: place, periods: own ?? usual },
  );
}

const periodsOf = (day: ShiftDay): Period[] => (day.kind === "off" ? [] : day.periods);

export const endsNextDay = ({ start, end }: Period) => start !== "" && end !== "" && end < start;

const minuteOfDay = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));

/** A period in minutes from the start of its day, or null while it has no usable times. */
function span({ start, end }: Period): { from: number; to: number } | null {
  if (!start || !end || start === end) return null;
  const from = minuteOfDay(start);
  const to = minuteOfDay(end);
  return { from, to: to < from ? to + MINUTES_PER_DAY : to };
}

export function dayMinutes(day: ShiftDay): number {
  return periodsOf(day).reduce((total, period) => {
    const range = span(period);
    return range ? total + range.to - range.from : total;
  }, 0);
}

export function summarizeWeek(days: ShiftDay[]) {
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
  // The week repeats, so Saturday is followed by Sunday.
  const next = days[(index + 1) % days.length];
  const nextStart = next && periodsOf(next)[0]?.start;
  const last = second ?? first;
  if (nextStart && last && last.to > MINUTES_PER_DAY + minuteOfDay(nextStart)) return "night";
  return null;
}

export function weekProblems(days: ShiftDay[]): { noWork: boolean; days: DayProblem[] } {
  return {
    noWork: days.every((day) => day.kind === "off"),
    days: days.flatMap((_, day) => {
      const code = dayProblem(days, day);
      return code ? [{ day, code }] : [];
    }),
  };
}

/** The form's problems, with a fault of the usual hours told once and not for each day. */
export function draftProblems(draft: ShiftDraft) {
  const { noWork, days } = weekProblems(draftToDays(draft));
  const follows = (index: number) => {
    const day = draft.days[index % draft.days.length];
    return day !== undefined && !day.off && day.own === null;
  };
  // A night is the usual hours' fault only when the day it runs into has them too.
  const isUsual = ({ day, code }: DayProblem) =>
    follows(day) && (code !== "night" || follows(day + 1));
  return {
    noWork,
    usual: days.find(isUsual)?.code ?? null,
    days: days.filter((problem) => !isUsual(problem)),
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
  return {
    name: fields.some(([field]) => field === "name"),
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
