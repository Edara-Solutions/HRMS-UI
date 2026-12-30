import { addDays, daysBetween } from "@/shared/lib/date-edge";

import { type AssignDraft, type ScheduledPerson } from "./assignment";

type Assignment = ScheduledPerson["assignments"][number];

/** The whole assignment, or only its last day. */
export type Grip = "move" | "end";

export interface Stretch {
  from: string;
  /** `null` for an assignment with no last day. */
  to: string | null;
}

export const earliestFor = ({ today, hireDate }: Pick<ScheduledPerson, "today" | "hireDate">) =>
  hireDate > today ? hireDate : today;

/**
 * The server moves a planned assignment only. Another last day is sent from the same first day,
 * which it takes from today on.
 */
export function liftable({ state, startsOn }: Assignment, today: string) {
  const planned = state === "SCHEDULED";
  return { move: planned, end: planned || (state === "ACTIVE" && startsOn === today) };
}

/**
 * The dates after dragging by some days. `lastShown` is where a bar with no last day ends on the
 * board, which is where its last day is taken from.
 */
export function shifted(
  base: Stretch,
  grip: Grip,
  days: number,
  earliest: string,
  lastShown = base.from,
): Stretch & { blocked: boolean } {
  if (days === 0) return { ...base, blocked: false };
  if (grip === "end") {
    const wanted = addDays(base.to ?? lastShown, days);
    const blocked = wanted < base.from;
    return { from: base.from, to: blocked ? base.from : wanted, blocked };
  }
  const wanted = addDays(base.from, days);
  const blocked = wanted < earliest;
  const from = blocked ? earliest : wanted;
  const to = base.to ? addDays(base.to, daysBetween(base.from, from)) : null;
  return { from, to, blocked };
}

const when = ({ from, to }: Stretch): AssignDraft["when"] =>
  to ? { kind: "while", from, to } : { kind: "date", from };

/** The form for an assignment that was moved or given another last day. */
export function movedDraft(assignment: Assignment, stretch: Stretch): AssignDraft {
  const { publicId, shiftPublicId, startsOn, cycleStartsOn, state } = assignment;
  return {
    shiftPublicId,
    when: when(stretch),
    board: {
      shiftPublicId,
      startsOn,
      cycleStartsOn,
      // One begun today is replaced by its first day.
      replacesPublicId: state === "SCHEDULED" ? publicId : undefined,
    },
  };
}

/** The form for days chosen on the board, in either order. */
export function selectedDraft(one: string, other: string): AssignDraft {
  const [from, to] = one <= other ? [one, other] : [other, one];
  return { shiftPublicId: null, when: from === to ? { kind: "date", from } : when({ from, to }) };
}

/** Which day a point of the track is on, counted from the side the reading starts on. */
export function dayAtPoint(
  x: number,
  { left, right }: { left: number; right: number },
  width: number,
  count: number,
  rtl: boolean,
) {
  const day = Math.floor((rtl ? right - x : x - left) / width);
  return Math.max(0, Math.min(count - 1, day));
}

export function arrowStep(key: string, rtl: boolean) {
  const forward = rtl ? -1 : 1;
  if (key === "ArrowRight") return { days: forward, rows: 0 };
  if (key === "ArrowLeft") return { days: -forward, rows: 0 };
  if (key === "ArrowDown") return { days: 0, rows: 1 };
  if (key === "ArrowUp") return { days: 0, rows: -1 };
  return null;
}
