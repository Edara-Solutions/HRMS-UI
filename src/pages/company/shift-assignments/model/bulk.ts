import { OperationRefusal } from "@/shared/api";

import type { AssignmentBody, ScheduledPerson } from "./assignment";

export const bulkLimit = 1000;

/** Always by id, so that only those who were seen and chosen are assigned. */
export type BulkBody = AssignmentBody & { userPublicIds: string[] };

export interface Listed {
  publicId: string;
  name: string | null;
}

export interface RefusedPerson extends Listed {
  code: string;
}

export interface BulkOutcome {
  assigned: Listed[];
  unchanged: Listed[];
  notAssigned: RefusedPerson[];
}

export const latestToday = (people: readonly ScheduledPerson[], fallback: string) =>
  people.reduce((latest, { today }) => (today > latest ? today : latest), fallback);

const reasons = [
  "EMPLOYEE_NOT_FOUND",
  "EMPLOYEE_LEFT",
  "BEFORE_TODAY",
  "BEFORE_HIRE_DATE",
  "DELETED_SHIFT_WOULD_RETURN",
  "END_BEFORE_START",
  "CYCLE_ON_WEEKLY_SHIFT",
  "CYCLE_AFTER_START",
  "WORK_PERIODS_CLASH",
] as const;
export type Reason = (typeof reasons)[number] | "other";

/** The refused, together by reason. A code this build does not know is only "other". */
export function byReason(refused: readonly RefusedPerson[]) {
  const groups = new Map<Reason, RefusedPerson[]>();
  for (const person of refused) {
    const reason = reasons.find((known) => known === person.code) ?? "other";
    groups.set(reason, [...(groups.get(reason) ?? []), person]);
  }
  return [...groups];
}

/** Those for whom another Shift or day could work. */
export const fixable = (refused: readonly RefusedPerson[]) =>
  refused.filter(({ code }) => code !== "EMPLOYEE_NOT_FOUND" && code !== "EMPLOYEE_LEFT");

export type BulkRefusal = "conflict" | "notFound" | "date" | "limit" | "other";

/** Why the whole request was refused; `null` for a failure that is not a refusal. */
export function readBulkRefusal(error: unknown): BulkRefusal | null {
  if (!(error instanceof OperationRefusal) || ![400, 404, 409, 422].includes(error.status))
    return null;
  if (error.status === 404) return "notFound";
  if (error.status === 409) return "conflict";
  const fields = error.invalidParams.map((path) => path.replace(/^\//, ""));
  if (fields.some((field) => field === "startsOn" || field === "endsOn")) return "date";
  if (fields.some((field) => field.endsWith("PublicIds") || field.endsWith("PublicId")))
    return "limit";
  return "other";
}
