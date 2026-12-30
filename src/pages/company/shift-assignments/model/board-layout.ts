import { isNight, type Repeats, type ShiftDay } from "@/features/company-shifts";
import { addDays, daysBetween, weekdayOf } from "@/shared/lib/date-edge";

import type { ScheduledPerson } from "./assignment";

export type Weeks = 2 | 4;
/** `unknown` for a Shift that is deleted or cannot be read. */
export type Pattern = "day" | "night" | "rotation" | "unknown";

type Assignment = ScheduledPerson["assignments"][number];

/** What of a Shift the board draws. */
export interface DrawnShift {
  publicId: string;
  repeats: Repeats;
  days: ShiftDay[];
  nextChangeOn: string | null;
}

export interface Span {
  /** Days from the board's first. */
  offset: number;
  length: number;
}

export interface Bar extends Span {
  from: string;
  /** The last day drawn. */
  to: string;
  assignment: Assignment | undefined;
  name: { name: string; nameLanguage: "en" | "ar"; secondName: string | null };
  pattern: Pattern;
  /** Free days, counted from the bar's first. */
  free: number[];
  /** Whether the assignment's last day is on this piece, to be taken hold of. */
  ends: boolean;
}

/** The Sunday on or before a day, as the portal's other calendars start their weeks. */
export const weekStart = (date: string) => addDays(date, -weekdayOf(date));

export const boardDays = (start: string, weeks: Weeks) =>
  Array.from({ length: weeks * 7 }, (_, at) => addDays(start, at));

function isFree(shift: DrawnShift, cycleStartsOn: string | null, date: string) {
  // The hours after a change are not known here.
  if (shift.nextChangeOn && date >= shift.nextChangeOn) return false;
  let at: number = weekdayOf(date);
  if (shift.repeats === "rotation") {
    if (!cycleStartsOn) return false;
    const length = shift.days.length;
    at = ((daysBetween(cycleStartsOn, date) % length) + length) % length;
  }
  return shift.days[at]?.kind === "off";
}

function patternOf(shift: DrawnShift | undefined): Pattern {
  if (!shift) return "unknown";
  if (shift.repeats === "rotation") return "rotation";
  return shift.days.some(isNight) ? "night" : "day";
}

/**
 * A temporary Shift splits a longer one in two. One with no last day has its end on the piece after
 * which nothing returns to it and no other open Shift takes over.
 */
function isLastPiece({ periods, assignments }: ScheduledPerson, { assignment, to }: Bar) {
  if (!assignment) return false;
  if (assignment.endsOn) return to === assignment.endsOn;
  const later = periods.filter((period) => period.startsOn > to);
  if (later.length === 0) return true;
  if (later.some((period) => period.assignmentPublicId === assignment.publicId)) return false;
  return later.some((period) =>
    assignments.some(
      (other) => other.publicId === period.assignmentPublicId && other.endsOn === null,
    ),
  );
}

/** One bar for each assignment's stretch among the days shown. */
export function rowBars(
  person: ScheduledPerson,
  start: string,
  count: number,
  shifts: readonly DrawnShift[],
): Bar[] {
  const end = addDays(start, count - 1);
  const bars: Bar[] = [];
  for (const period of person.periods) {
    const from = period.startsOn > start ? period.startsOn : start;
    const to = period.endsOn === null || period.endsOn > end ? end : period.endsOn;
    if (!period.shiftPublicId || !period.shiftName || from > to) continue;
    const assignment = person.assignments.find(
      (item) => item.publicId === period.assignmentPublicId,
    );
    const shift = shifts.find((item) => item.publicId === period.shiftPublicId);
    const offset = daysBetween(start, from);
    const length = daysBetween(from, to) + 1;
    const free: number[] = [];
    for (let at = 0; shift && at < length; at += 1)
      if (isFree(shift, assignment?.cycleStartsOn ?? null, addDays(from, at))) free.push(at);
    const last = bars.at(-1);
    // One assignment read as two periods that touch is still one bar.
    if (
      last?.assignment &&
      last.assignment.publicId === assignment?.publicId &&
      last.offset + last.length === offset
    ) {
      last.free.push(...free.map((at) => at + last.length));
      last.length += length;
      last.to = to;
      continue;
    }
    bars.push({
      offset,
      length,
      from,
      to,
      assignment,
      name: {
        name: period.shiftName,
        nameLanguage: period.shiftNameLanguage ?? "en",
        secondName: period.shiftSecondName,
      },
      pattern: patternOf(shift),
      free,
      ends: false,
    });
  }
  for (const bar of bars) bar.ends = isLastPiece(person, bar);
  return bars;
}

/** The stretches with no Shift, from the hire date on. */
export function noScheduleSpans(
  person: ScheduledPerson,
  bars: readonly Span[],
  start: string,
  count: number,
): Span[] {
  const spans: Span[] = [];
  let next = Math.max(0, daysBetween(start, person.hireDate));
  for (const { offset, length } of [...bars, { offset: count, length: 0 }]) {
    if (offset > next) spans.push({ offset: next, length: offset - next });
    next = Math.max(next, offset + length);
  }
  return spans;
}
