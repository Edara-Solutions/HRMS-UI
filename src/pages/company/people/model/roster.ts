import { z } from "zod";

import { companyPeopleOperations as operations } from "@/shared/api";

type Operations = typeof operations;
export type Person = z.output<Operations["users"]["responses"]["200"]>["items"][number];
export type PersonStatus = Person["status"];
export type BulkOutcome = z.output<Operations["deleteUsers"]["responses"]["200"]>;
export type NewPerson = z.input<Operations["createUser"]["requestSchema"]>["body"];
export type StatusItem = z.input<Operations["updateUsers"]["requestSchema"]>["body"][number];

export const personStatuses = [
  "ACTIVE",
  "ONBOARDING",
  "PROBATION",
  "SUSPENDED",
  "TERMINATED",
  "RESIGNED",
] as const satisfies readonly PersonStatus[];

const usableStatuses: readonly PersonStatus[] = ["ACTIVE", "ONBOARDING", "PROBATION"];

/** Resigned or terminated: someone who no longer works for the Company and has a leaving date. */
export function isFormerStatus(status: PersonStatus): boolean {
  return status === "RESIGNED" || status === "TERMINATED";
}

/**
 * One status for everyone chosen. A move to a former status carries the termination date and
 * leaving note they all get; a move back to a current status carries the date former employees
 * return on.
 */
export interface StatusChange {
  status: PersonStatus;
  terminationDate: string | null;
  terminationNote: string;
  returnDate: string;
}

export type BulkAction = ({ kind: "status" } & StatusChange) | { kind: "delete" };

/**
 * The update for each chosen person. A current status sends `null` as the termination date so a
 * returning person's old date is cleared in the same update; only a returning person gets the
 * return date, which starts their new Employment Period.
 */
export function statusChangeItems(
  targets: readonly Pick<Person, "publicId" | "status">[],
  change: StatusChange,
): StatusItem[] {
  const leaving = isFormerStatus(change.status);
  const note = change.terminationNote.trim();
  return targets.map(({ publicId, status }) => ({
    publicId,
    status: change.status,
    ...(!leaving && isFormerStatus(status) && { hireDate: change.returnDate }),
    terminationDate: leaving ? change.terminationDate : null,
    ...(leaving && note !== "" && { terminationNote: note }),
  }));
}

export function mayBreakOwnerContinuity(
  action: { kind: "delete" } | (Pick<StatusChange, "status"> & { kind: "status" }),
  person: Person,
): boolean {
  return (
    person.ownerContinuity.holdsOwnerRole &&
    (action.kind === "delete" || !usableStatuses.includes(action.status))
  );
}

export const rosterPageSize = 20;

/** Roster search is URL state: validated, bounded, and falling back instead of failing. */
export const rosterSearchSchema = z.object({
  q: z.string().trim().max(100).optional().catch(undefined),
  status: z.enum(personStatuses).optional().catch(undefined),
  page: z.coerce.number().int().min(1).optional().catch(undefined),
});

export type RosterSearch = z.infer<typeof rosterSearchSchema>;

export interface BulkSummary {
  succeeded: number;
  /** Submitted positions (1-based) the server declared failed; its message text is never shown. */
  failedPositions: number[];
  /** Submitted items the response accounts for neither way: their outcome is unknown. */
  unaccounted: number;
}

/** Reads a bulk result without assuming all-or-nothing: each submitted item is success, failure or unknown. */
export function summarizeBulk(
  outcome: { success: unknown[]; errors: { index: number }[] },
  submitted: number,
): BulkSummary {
  const failedPositions = [...new Set(outcome.errors.map((error) => error.index))]
    .filter((index) => index >= 0 && index < submitted)
    .sort((left, right) => left - right)
    .map((index) => index + 1);
  return {
    succeeded: outcome.success.length,
    failedPositions,
    unaccounted: Math.max(0, submitted - outcome.success.length - failedPositions.length),
  };
}

const bulkRowSchema = operations.createUsers.requestSchema.shape.body.element;

export interface ParsedRows {
  rows: NewPerson[];
  /** 1-based line numbers that are not `First, Last, Email`. */
  invalidLines: number[];
}

/**
 * One person per non-empty line as `First name, Last name, Email`, each starting on `hireDate`,
 * validated by the generated item schema.
 */
export function parseBulkRows(text: string, hireDate: string): ParsedRows {
  const rows: NewPerson[] = [];
  const invalidLines: number[] = [];
  text.split(/\r?\n/).forEach((line, index) => {
    if (line.trim() === "") return;
    const [firstName = "", lastName = "", email = "", ...rest] = line
      .split(",")
      .map((cell) => cell.trim());
    const parsed = bulkRowSchema.safeParse({ firstName, lastName, email, hireDate });
    if (rest.length > 0 || !parsed.success) invalidLines.push(index + 1);
    else rows.push(parsed.data);
  });
  return { rows, invalidLines };
}

/** The last leaving date among the former employees chosen: a return must come after it. */
export function latestLeavingDateOf(
  people: readonly Pick<Person, "status" | "terminationDate">[],
): string | null {
  return people.reduce<string | null>((latest, { status, terminationDate }) => {
    const left = isFormerStatus(status) ? (terminationDate?.slice(0, 10) ?? null) : null;
    return left !== null && (latest === null || left > latest) ? left : latest;
  }, null);
}

/**
 * One Organization Assignment change for everyone chosen: each catalog field is left as each person
 * holds it (`undefined`), cleared (`null`), or set to an entry. Without an effective date the server
 * dates each change today on that person's own clock.
 */
export interface AssignmentChange {
  branchPublicId?: string | null;
  departmentPublicId?: string | null;
  levelPublicId?: string | null;
  jobPublicId?: string | null;
  effectiveDate: string;
}

/** The update for each chosen person: only the fields the change sets, and its date if given. */
export function assignmentChangeItems(
  targets: readonly Pick<Person, "publicId">[],
  change: AssignmentChange,
): StatusItem[] {
  return targets.map(({ publicId }) => ({
    publicId,
    ...(change.branchPublicId !== undefined && { branchPublicId: change.branchPublicId }),
    ...(change.departmentPublicId !== undefined && {
      departmentPublicId: change.departmentPublicId,
    }),
    ...(change.levelPublicId !== undefined && { levelPublicId: change.levelPublicId }),
    ...(change.jobPublicId !== undefined && { jobPublicId: change.jobPublicId }),
    ...(change.effectiveDate !== "" && { assignmentEffectiveDate: change.effectiveDate }),
  }));
}
