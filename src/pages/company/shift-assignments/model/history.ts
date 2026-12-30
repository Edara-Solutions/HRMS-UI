import {
  type companyPeopleOperations as operations,
  type OperationInput,
  type OperationResult,
} from "@/shared/api";
import { addDays, daysBetween } from "@/shared/lib/date-edge";

import type { SchedulePeriod } from "./assignment";

export type PastAssignment = OperationResult<
  typeof operations.listShiftAssignments
>["items"][number];
export type PastDayChange = OperationResult<typeof operations.listDayChanges>["items"][number];
export type DayChangeAnswer = OperationResult<typeof operations.previewDayCorrection>["before"];
export type AssignmentCorrection = OperationInput<typeof operations.previewCorrection>["body"];
export type DayCorrection = OperationInput<typeof operations.previewDayCorrection>["body"];
type Day = NonNullable<DayCorrection["day"]>;

export type HistoryEntry =
  | { kind: "shift"; date: string; record: PastAssignment }
  | { kind: "day"; date: string; record: PastDayChange };

/** Shifts and changes of single days in one list, newest first. */
export function historyEntries(
  assignments: readonly PastAssignment[],
  days: readonly PastDayChange[],
): HistoryEntry[] {
  const entries: HistoryEntry[] = [
    ...assignments.map((record) => ({ kind: "shift" as const, date: record.startsOn, record })),
    ...days.map((record) => ({ kind: "day" as const, date: record.date, record })),
  ];
  // Of two on one date the later one written comes first, as it was read after.
  return entries.reverse().sort((a, b) => b.date.localeCompare(a.date));
}

const inForce = ({ state }: { state: PastAssignment["state"] }) =>
  state !== "CANCELLED" && state !== "CORRECTED";

/**
 * Whether a Rotation added like this is already there: the same first and last day, its cycle
 * beginning on the first. Any other difference starts the cycle again, which changes days.
 */
export const holdsRotation = (
  records: readonly PastAssignment[],
  { shiftPublicId, startsOn, endsOn }: NonNullable<AssignmentCorrection["assignment"]>,
) =>
  records.some(
    (record) =>
      inForce(record) &&
      record.shiftPublicId === shiftPublicId &&
      record.startsOn === startsOn &&
      record.cycleStartsOn === startsOn &&
      (record.chosenEndsOn ?? undefined) === endsOn,
  );

/** Only what began before today is corrected; anything later is assigned or cancelled. */
export const isCorrectable = (entry: HistoryEntry, today: string) =>
  inForce(entry.record) && entry.date < today;

/** What the correction form holds. */
export type CorrectionTask =
  | {
      kind: "shift";
      /** Absent for one that was forgotten. */
      record?: PastAssignment;
      shiftPublicId: string | null;
      from?: string;
      to?: string;
      reason: string;
    }
  | { kind: "remove"; record: PastAssignment; reason: string }
  | {
      kind: "day";
      record: PastDayChange;
      dayKind: Day["kind"];
      periods: { start: string; end: string }[];
      reason: string;
    }
  | { kind: "removeDay"; record: PastDayChange; reason: string };

/** A planned Shift being cancelled is asked about in the same place. */
export type HistoryTask = CorrectionTask | { kind: "cancel"; record: PastAssignment };

const periodsOf = (record: PastDayChange) =>
  record.day.kind === "off" ? [] : record.day.periods.map((period) => ({ ...period }));

export const shiftTask = (record?: PastAssignment): CorrectionTask => ({
  kind: "shift",
  record,
  shiftPublicId: record?.shiftPublicId ?? null,
  from: record?.startsOn,
  // The day HR chose, which employment dates may have brought forward since.
  to: record?.chosenEndsOn ?? undefined,
  reason: "",
});

export const dayTask = (record: PastDayChange): CorrectionTask => ({
  kind: "day",
  record,
  dayKind: record.day.kind,
  periods: periodsOf(record),
  reason: "",
});

function sameDay({ record, dayKind, periods }: Extract<CorrectionTask, { kind: "day" }>) {
  if (dayKind !== record.day.kind) return false;
  return dayKind === "off" || JSON.stringify(periods) === JSON.stringify(periodsOf(record));
}

function sameShift({
  record,
  shiftPublicId,
  from,
  to,
}: Extract<CorrectionTask, { kind: "shift" }>) {
  return (
    record !== undefined &&
    shiftPublicId === record.shiftPublicId &&
    from === record.startsOn &&
    to === (record.chosenEndsOn ?? undefined)
  );
}

/** Whether leaving the form would lose something typed. */
export function isTaskChanged(task: HistoryTask | null) {
  if (!task || task.kind === "cancel") return false;
  if (task.reason !== "") return true;
  if (task.kind === "day") return !sameDay(task);
  if (task.kind !== "shift") return false;
  if (task.record) return !sameShift(task);
  return task.shiftPublicId !== null || task.from !== undefined || task.to !== undefined;
}

type ShiftTask = Extract<CorrectionTask, { kind: "shift" }>;

/** The record's own cycle date, while the form keeps to its Rotation. */
export const keptCycle = ({ record, shiftPublicId }: ShiftTask) =>
  record && shiftPublicId === record.shiftPublicId ? record.cycleStartsOn : null;

const commonDivisor = (a: number, b: number): number => (b ? commonDivisor(b, a % b) : a);

/**
 * A number of days that every cycle a Rotation has had divides, so that moving its Day 1 by that
 * many moves no day.
 */
export function rotationSpan(
  sets: readonly { days: readonly unknown[]; cancelledAt: string | null }[],
) {
  const lengths = sets.filter((set) => set.cancelledAt === null).map((set) => set.days.length);
  if (!lengths.length) return undefined;
  return lengths.reduce((span, length) => (span / commonDivisor(span, length)) * length);
}

/**
 * Day 1 of the cycle once corrected. A kept cycle goes back by whole cycles to a first day before
 * it, so that no later day moves; `undefined` when that needs a length that cannot be read.
 */
export function cycleDay1(task: ShiftTask, rotationDays?: number) {
  const { from } = task;
  const cycle = keptCycle(task);
  if (!from || !cycle) return from;
  if (cycle <= from) return cycle;
  if (!rotationDays) return undefined;
  return addDays(cycle, -Math.ceil(daysBetween(from, cycle) / rotationDays) * rotationDays);
}

/** The change asked for, without its reason: `null` while it is unfinished or changes nothing. */
export function assignmentCorrection(
  task: CorrectionTask,
  rotationDays?: number,
): AssignmentCorrection | null {
  if (task.kind === "remove") return { replacesPublicId: task.record.publicId };
  if (task.kind !== "shift") return null;
  const { record, shiftPublicId, from, to } = task;
  if (!shiftPublicId || !from || sameShift(task)) return null;
  const day1 = cycleDay1(task, rotationDays);
  if (!day1) return null;
  // Left out, the server keeps the cycle date, or takes the first day where that is earlier.
  const cycle = keptCycle(task);
  const movedBack = Boolean(cycle) && from < (cycle ?? from);
  return {
    ...(record && { replacesPublicId: record.publicId }),
    assignment: {
      shiftPublicId,
      startsOn: from,
      ...(to && { endsOn: to }),
      ...(movedBack && { cycleStartsOn: day1 }),
    },
  };
}

export function dayCorrection(task: CorrectionTask): DayCorrection | null {
  if (task.kind === "removeDay") return { date: task.record.date, day: null };
  if (task.kind !== "day" || sameDay(task)) return null;
  const { record, dayKind, periods } = task;
  if (dayKind === "off") return { date: record.date, day: { kind: dayKind } };
  const whole = periods.flatMap(({ start, end }) => (start && end ? [{ start, end }] : []));
  if (!whole.length || whole.length !== periods.length) return null;
  return { date: record.date, day: { kind: dayKind, periods: whole } };
}

export interface ChangedDays {
  from: string;
  /** `null` when it goes on. */
  to: string | null;
  before: SchedulePeriod | undefined;
  after: SchedulePeriod | undefined;
}

const covering = (periods: readonly SchedulePeriod[], date: string) =>
  periods.find((item) => item.startsOn <= date && (item.endsOn === null || date <= item.endsOn));

/** The stretches of days on which another Shift, or none, would be worked. */
export function changedDays(
  before: readonly SchedulePeriod[],
  after: readonly SchedulePeriod[],
): ChangedDays[] {
  const starts = [
    ...new Set(
      [...before, ...after].flatMap(({ startsOn, endsOn }) =>
        endsOn ? [startsOn, addDays(endsOn, 1)] : [startsOn],
      ),
    ),
  ].sort();
  const changes: ChangedDays[] = [];
  starts.forEach((from, index) => {
    const next = starts[index + 1];
    const was = covering(before, from);
    const will = covering(after, from);
    if ((was?.shiftPublicId ?? null) === (will?.shiftPublicId ?? null)) return;
    const to = next ? addDays(next, -1) : null;
    const last = changes.at(-1);
    if (
      last?.to === addDays(from, -1) &&
      last.before?.shiftPublicId === was?.shiftPublicId &&
      last.after?.shiftPublicId === will?.shiftPublicId
    )
      last.to = to;
    else changes.push({ from, to, before: was, after: will });
  });
  return changes;
}
