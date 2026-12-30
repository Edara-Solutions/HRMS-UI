import {
  type ChangeDates,
  changeDates,
  type DateProblem,
  type When,
} from "@/features/company-shifts";
import {
  classifyMutationFailure,
  type companyPeopleOperations as operations,
  type OperationInput,
  OperationRefusal,
  type OperationResult,
} from "@/shared/api";
import { addDays, daysBetween } from "@/shared/lib/date-edge";

export type ScheduledPerson = OperationResult<typeof operations.peopleSchedules>["items"][number];
export type SchedulePeriod = ScheduledPerson["periods"][number];
export type AssignmentPreview = OperationResult<typeof operations.previewShiftAssignment>;
export type AssignmentBody = OperationInput<typeof operations.assignShift>["body"];

/** What the form holds. */
export interface AssignDraft {
  shiftPublicId: string | null;
  when: When;
  /** The board filled it, so closing it puts the board back. */
  placed?: boolean;
  /** Set for a form the board filled from an assignment. */
  board?: {
    shiftPublicId: string;
    /** Its first day before it was moved. */
    startsOn: string;
    cycleStartsOn: string | null;
    replacesPublicId?: string;
  };
}

export const emptyDraft: AssignDraft = { shiftPublicId: null, when: { kind: "today" } };

export const isHiredLater = ({ hireDate, today }: Pick<ScheduledPerson, "hireDate" | "today">) =>
  hireDate > today;

/** The form as it opens: someone hired later can start no sooner than their hire date. */
export const draftFor = (person: ScheduledPerson): AssignDraft =>
  isHiredLater(person)
    ? { shiftPublicId: null, when: { kind: "date", from: person.hireDate } }
    : emptyDraft;

export function isChanged(
  { shiftPublicId, when, board, placed }: AssignDraft,
  person: ScheduledPerson | null,
) {
  // Days the board filled in are nothing the reader typed: only a Shift they pick is.
  const opened = placed ? when : person ? draftFor(person).when : emptyDraft.when;
  return (
    board !== undefined ||
    shiftPublicId !== null ||
    when.kind !== opened.kind ||
    when.from !== opened.from ||
    when.to !== opened.to
  );
}

/** A Day Change in force on the person's own today. */
export const dayChangeToday = ({ dayChanges, today }: ScheduledPerson) =>
  dayChanges.find((change) => change.date === today && change.state !== "CANCELLED");

interface ReadDraft {
  body: AssignmentBody | null;
  dates?: ChangeDates;
  problems: { from?: DateProblem; to?: DateProblem };
}

/** What a moved assignment adds: what it replaces, and its cycle carried along with it. */
function moving(board: AssignDraft["board"], shiftPublicId: string, startsOn: string) {
  if (!board) return {};
  const { replacesPublicId, cycleStartsOn } = board;
  // Another Shift starts a cycle of its own.
  const cycle = shiftPublicId === board.shiftPublicId ? cycleStartsOn : null;
  return {
    ...(replacesPublicId && { replacesPublicId }),
    ...(cycle && { cycleStartsOn: addDays(cycle, daysBetween(board.startsOn, startsOn)) }),
  };
}

/** The request the form makes, once it is whole. `today` is the person's own. */
export function readDraft({ shiftPublicId, when, board }: AssignDraft, today: string): ReadDraft {
  const { dates, from, to } = changeDates(when, today);
  return {
    body:
      shiftPublicId && dates
        ? { shiftPublicId, ...dates, ...moving(board, shiftPublicId, dates.startsOn) }
        : null,
    dates,
    problems: { from, to },
  };
}

export type RefusalReason =
  | "beforeToday"
  | "beforeHire"
  /** Only once a fresh read no longer lists them. */
  | "left"
  | "deletedShift"
  | "date"
  /** It would give them two work periods at once. */
  | "clash"
  | "notFound"
  | "conflict"
  | "other";

export interface Refusal {
  field: "from" | "to" | "form";
  reason: RefusalReason;
}

const refusalStatuses = [400, 404, 409, 422];

/**
 * Where the server's refusal belongs and why. It names the field only, so the reason is worked out
 * from what was asked and what is known of the person. `null` for a failure that is not a refusal.
 */
export function readRefusal(
  error: unknown,
  { today, hireDate }: Pick<ScheduledPerson, "today" | "hireDate">,
  { startsOn }: AssignmentBody,
  hasLeft: boolean,
): Refusal | null {
  if (!(error instanceof OperationRefusal) || !refusalStatuses.includes(error.status)) return null;
  if (error.status === 404) return { field: "form", reason: "notFound" };
  if (error.status === 409) return { field: "form", reason: "conflict" };
  const fields = error.invalidParams.map((path) => path.replace(/^\//, ""));
  if (error.code === "WORK_PERIODS_CLASH")
    return { field: fields.includes("endsOn") ? "to" : "from", reason: "clash" };
  if (fields.includes("startsOn")) {
    const reason =
      startsOn < today
        ? "beforeToday"
        : startsOn < hireDate
          ? "beforeHire"
          : hasLeft
            ? "left"
            : "date";
    return { field: "from", reason };
  }
  if (fields.includes("endsOn")) return { field: "to", reason: "deletedShift" };
  return { field: "form", reason: "other" };
}

const shiftDay = (date: string, by: number) => {
  const moved = new Date(`${date}T00:00:00Z`);
  moved.setUTCDate(moved.getUTCDate() + by);
  return moved.toISOString().slice(0, 10);
};
/** A save that may have gone through: no answer, a failing server, or one that cannot be read. */
export const isUnconfirmed = (error: unknown) =>
  ["uncertain", "contract"].includes(classifyMutationFailure(error).kind);

export const dayAfter = (date: string) => shiftDay(date, 1);

const covering = (periods: SchedulePeriod[], date: string) =>
  periods.find(
    (period) => period.startsOn <= date && (period.endsOn === null || date <= period.endsOn),
  );

/** What happens after the new Shift starts, on the given day. */
export type Following =
  /** A planned Shift starts, the new one returns, or an earlier one comes back. */
  | { kind: "takesOver" | "returns" | "resumes"; date: string; period: SchedulePeriod }
  /** A Shift that took over goes on past the last day. */
  | { kind: "continues"; date: string; period: SchedulePeriod }
  | { kind: "nothing"; date: string };

export type Effect = { kind: "same" } | { kind: "change"; follows: Following[]; replaces: boolean };

/** What applies the day after the last one of a temporary assignment. */
function afterLastDay(
  periods: SchedulePeriod[],
  last: string,
  ranBefore: ReadonlySet<string | null>,
): Following {
  const day = dayAfter(last);
  const period = covering(periods, day);
  if (!period?.shiftPublicId) return { kind: "nothing", date: last };
  if (ranBefore.has(period.assignmentPublicId)) return { kind: "resumes", date: day, period };
  return period.startsOn < day
    ? { kind: "continues", date: last, period }
    : { kind: "takesOver", date: day, period };
}

/**
 * Whether the person has this weekly Shift for good, so that assigning it changes nothing. A
 * Rotation assigned again restarts its cycle.
 */
export const holdsForGood = (
  { current }: ScheduledPerson,
  shift: { publicId: string; repeats: string },
) => shift.repeats === "week" && current?.shiftPublicId === shift.publicId && !current.endsOn;

/** Whether the person is on the Shift the day before the first day asked for. */
export const isOnBefore = (
  { current, today }: ScheduledPerson,
  { periods }: AssignmentPreview,
  { startsOn, shiftPublicId }: AssignmentBody,
) =>
  covering(periods, shiftDay(startsOn, -1))?.shiftPublicId === shiftPublicId ||
  // Replacing what started today leaves no day before to read.
  (startsOn === today && current?.shiftPublicId === shiftPublicId);

/** What the previewed periods mean for the request. The new assignment has no public id yet. */
export function effectOf(preview: AssignmentPreview, body: AssignmentBody, held: boolean): Effect {
  if (held) return { kind: "same" };
  const { periods } = preview;
  // The one being moved is not another Shift that gets replaced.
  const replaces = preview.replacedPublicIds.some((id) => id !== body.replacesPublicId);
  const added = periods.findIndex(
    (period) => period.assignmentPublicId === null && period.shiftPublicId === body.shiftPublicId,
  );
  if (added < 0) return replaces ? { kind: "change", follows: [], replaces } : { kind: "same" };
  const { startsOn, endsOn } = body;
  const follows = periods
    .slice(added + 1)
    .filter((period) => period.shiftPublicId && (!endsOn || period.startsOn <= endsOn))
    .map((period): Following => ({
      kind: period.assignmentPublicId === null ? "returns" : "takesOver",
      date: period.startsOn,
      period,
    }));
  if (endsOn) {
    const ranBefore = new Set(
      periods
        .filter((period) => period.startsOn < startsOn && period.assignmentPublicId)
        .map((period) => period.assignmentPublicId),
    );
    const after = afterLastDay(periods, endsOn, ranBefore);
    follows.push(after);
    if (after.kind === "nothing") {
      const later = periods.find((period) => period.shiftPublicId && period.startsOn > endsOn);
      if (later) follows.push({ kind: "takesOver", date: later.startsOn, period: later });
    }
  }
  return { kind: "change", follows, replaces };
}
