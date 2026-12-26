import { z } from "zod";

import type { companyPeopleOperations } from "@/shared/api";
import type { AccessFacts, CompanyUser } from "@/shared/auth";
import { todayCalendarDate } from "@/shared/lib/format-date";
import { employmentNoteMaxLength } from "@/widgets/employment-history";

type Operations = typeof companyPeopleOperations;
export type PersonRecord = z.output<Operations["user"]["responses"]["200"]>;
export type PersonUpdate = z.input<Operations["updateUser"]["requestSchema"]>["body"];
export type RoleSummary = z.output<Operations["roles"]["responses"]["200"]>["items"][number];
export type RoleAssignment = z.output<Operations["userRole"]["responses"]["200"]>;
export type PersonSession = z.output<
  Operations["userSessions"]["responses"]["200"]
>["items"][number];

export const personStatuses = [
  "ACTIVE",
  "ONBOARDING",
  "PROBATION",
  "SUSPENDED",
  "TERMINATED",
  "RESIGNED",
] as const satisfies readonly PersonRecord["status"][];
const formerStatuses: readonly PersonRecord["status"][] = ["TERMINATED", "RESIGNED"];

/** Resigned or terminated: someone who no longer works for the Company. */
export function isFormerStatus(status: PersonRecord["status"]): boolean {
  return formerStatuses.includes(status);
}

export const employmentTypes = ["FULL_TIME", "PART_TIME", "CONTRACTOR", "INTERN"] as const;
export const workLocations = ["ONSITE", "REMOTE", "HYBRID"] as const;

/**
 * The only person fields this screen may change. Company, credentials, role, Owner and deletion are
 * separate commands, so no field outside this schema can ever reach the update body.
 */
export const personFormSchema = z
  .object({
    firstName: z.string().trim().min(1, "required").max(120, "tooLong"),
    lastName: z.string().trim().min(1, "required").max(120, "tooLong"),
    email: z.string().trim().min(1, "required").max(255, "tooLong").email("email"),
    employeeCode: z.string().trim().min(1, "required").max(50, "tooLong"),
    phone: z.string().trim().max(50, "tooLong"),
    branchPublicId: z.string().uuid().nullable(),
    departmentPublicId: z.string().uuid().nullable(),
    jobPublicId: z.string().uuid().nullable(),
    levelPublicId: z.string().uuid().nullable(),
    hireDate: z.string().trim().min(1, "required"),
    terminationDate: z.string().trim(),
    terminationNote: z.string().trim().max(employmentNoteMaxLength, "tooLong"),
    status: z.enum(personStatuses),
    employmentType: z.enum(employmentTypes).nullable(),
    workLocation: z.enum(workLocations).nullable(),
    managerPublicId: z.string().uuid().nullable(),
    hrPublicId: z.string().uuid().nullable(),
    /** The day an assignment change takes effect; today in the employee's zone unless changed. */
    assignmentEffectiveDate: z.string().trim(),
  })
  // A resigned or terminated employee needs the date they left; the server refuses one without it.
  .refine((values) => !isFormerStatus(values.status) || values.terminationDate !== "", {
    path: ["terminationDate"],
    message: "required",
  });

export type PersonFormValues = z.infer<typeof personFormSchema>;
export type PersonField = keyof PersonFormValues;

export function isPersonField(name: string): name is PersonField {
  return Object.hasOwn(personFormSchema.innerType().shape, name);
}

export function toPersonForm(person: PersonRecord): PersonFormValues {
  return {
    firstName: person.firstName,
    lastName: person.lastName,
    email: person.email,
    employeeCode: person.employeeCode,
    phone: person.phone ?? "",
    branchPublicId: person.branchPublicId ?? null,
    departmentPublicId: person.departmentPublicId ?? null,
    jobPublicId: person.job?.publicId ?? null,
    levelPublicId: person.level?.publicId ?? null,
    hireDate: person.hireDate.slice(0, 10),
    terminationDate: person.terminationDate?.slice(0, 10) ?? "",
    terminationNote: person.terminationNote ?? "",
    status: person.status,
    employmentType: person.employmentType,
    workLocation: person.workLocation,
    managerPublicId: person.manager?.publicId ?? null,
    hrPublicId: person.hr?.publicId ?? null,
    assignmentEffectiveDate: todayCalendarDate(person.effectiveTimeZone),
  };
}

/** The fields an Organization Assignment holds: changing any one dates a new assignment. */
const assignmentFields = [
  "branchPublicId",
  "departmentPublicId",
  "jobPublicId",
  "levelPublicId",
  "employmentType",
  "workLocation",
  "managerPublicId",
  "hrPublicId",
] as const satisfies readonly PersonField[];

/** Whether the edit changes the employee's Organization Assignment, so it needs a date. */
export function changesAssignment(dirty: Partial<Record<PersonField, boolean>>): boolean {
  return assignmentFields.some((field) => dirty[field]);
}

const currentStatuses: readonly PersonRecord["status"][] = [
  "ONBOARDING",
  "PROBATION",
  "ACTIVE",
  "SUSPENDED",
];
/** Moving a former (resigned or terminated) employee back to a current status. */
export function isReactivation(from: PersonRecord["status"], to: PersonRecord["status"]): boolean {
  return isFormerStatus(from) && currentStatuses.includes(to);
}

/** The catalog entries an employee holds: the form field and the embedded reference it names. */
const heldFields = [
  { field: "branchPublicId", reference: "branch" },
  { field: "departmentPublicId", reference: "department" },
  { field: "levelPublicId", reference: "level" },
  { field: "jobPublicId", reference: "job" },
] as const;
export type HeldField = (typeof heldFields)[number]["field"];

/**
 * The rehire rule as the form sees it: reactivating someone who still holds a deleted catalog
 * entry needs an active replacement or a cleared field first. Returns the fields still pending.
 */
export function deletedAssignmentsToReplace(
  person: PersonRecord,
  values: Pick<PersonFormValues, "status" | HeldField>,
): HeldField[] {
  if (!isReactivation(person.status, values.status)) return [];
  return heldFields
    .filter(({ field, reference }) => {
      const held = person[reference];
      return held?.deleted === true && values[field] === held.publicId;
    })
    .map(({ field }) => field);
}

/**
 * Only edited allow-listed fields are sent; an emptied optional text field becomes null. The
 * termination date and leaving note belong to former employees only: they are sent when set or
 * changed, and a reactivation clears the date.
 */
export function buildPersonUpdate(
  values: PersonFormValues,
  dirty: Partial<Record<PersonField, boolean>>,
  before?: Pick<PersonRecord, "status">,
): PersonUpdate {
  const update: PersonUpdate = {};
  if (dirty.firstName) update.firstName = values.firstName;
  if (dirty.lastName) update.lastName = values.lastName;
  if (dirty.email) update.email = values.email;
  if (dirty.employeeCode) update.employeeCode = values.employeeCode;
  if (dirty.phone) update.phone = values.phone || null;
  if (dirty.branchPublicId) update.branchPublicId = values.branchPublicId;
  if (dirty.departmentPublicId) update.departmentPublicId = values.departmentPublicId;
  if (dirty.jobPublicId) update.jobPublicId = values.jobPublicId;
  if (dirty.levelPublicId) update.levelPublicId = values.levelPublicId;
  if (dirty.hireDate) update.hireDate = values.hireDate;
  if (dirty.status) update.status = values.status;
  if (dirty.employmentType) update.employmentType = values.employmentType;
  if (dirty.workLocation) update.workLocation = values.workLocation;
  if (dirty.managerPublicId) update.managerPublicId = values.managerPublicId;
  if (dirty.hrPublicId) update.hrPublicId = values.hrPublicId;
  // A return starts its assignment on the new hire date, so only an ongoing change carries a date;
  // left untouched, the server dates it today on the employee's own clock.
  const returning = dirty.status && before && isReactivation(before.status, values.status);
  if (dirty.assignmentEffectiveDate && changesAssignment(dirty) && !returning)
    update.assignmentEffectiveDate = values.assignmentEffectiveDate;
  if (isFormerStatus(values.status) && dirty.terminationDate)
    update.terminationDate = values.terminationDate;
  if (isFormerStatus(values.status) && dirty.terminationNote)
    update.terminationNote = values.terminationNote.trim() || null;
  if (dirty.status && before && isReactivation(before.status, values.status))
    update.terminationDate = null;
  return update;
}

/**
 * A returning employee starts a new Employment Period, so the move back needs the day they return:
 * a hire date after the day they left. Returns the problem to show on the hire date, if any.
 */
export function returnDateProblem(
  person: Pick<PersonRecord, "status" | "terminationDate">,
  values: Pick<PersonFormValues, "status" | "hireDate">,
): "returnDate" | "leavingDateMissing" | null {
  if (!isReactivation(person.status, values.status)) return null;
  // A record from before Employment Periods may have no leaving date; it must be set first.
  if (!person.terminationDate) return "leavingDateMissing";
  return values.hireDate > person.terminationDate.slice(0, 10) ? null : "returnDate";
}

const usableStatuses: readonly PersonRecord["status"][] = ["ACTIVE", "ONBOARDING", "PROBATION"];

export interface PersonTarget {
  self: boolean;
  holdsOwnerRole: boolean;
  isLastUsableOwner: boolean;
}

export function personTarget(actor: CompanyUser, person: PersonRecord): PersonTarget {
  return {
    self: actor.publicId === person.publicId,
    holdsOwnerRole: person.ownerContinuity.holdsOwnerRole,
    isLastUsableOwner: person.ownerContinuity.isLastUsableOwner,
  };
}

export function statusOptionsFor(target: PersonTarget): readonly PersonRecord["status"][] {
  return target.isLastUsableOwner ? usableStatuses : personStatuses;
}

export type PersonWrite = { kind: "delete" } | { kind: "update"; status?: PersonRecord["status"] };

export function mayBreakOwnerContinuity(target: PersonTarget, write: PersonWrite): boolean {
  if (!target.holdsOwnerRole) return false;
  return (
    write.kind === "delete" ||
    (write.status !== undefined && !usableStatuses.includes(write.status))
  );
}

export type PersonCommand =
  | "invitation"
  | "password-reset"
  | "delete"
  | "revoke-session"
  | "assign-role"
  | "revoke-role"
  | "transfer";

/** Target predicates stay distinct (M06): self, Owner continuity, and the Owner-only transfer. */
export function targetFacts(
  target: PersonTarget,
  status: PersonRecord["status"],
  command: PersonCommand,
): Pick<AccessFacts, "target" | "requiresOwner"> {
  switch (command) {
    case "invitation":
      return { target: { self: target.self, lifecycleAllowed: status === "ONBOARDING" } };
    case "password-reset":
    case "revoke-session":
      return { target: { self: target.self } };
    case "delete":
      return { target: { self: target.self, usableOwnerRemains: !target.isLastUsableOwner } };
    case "assign-role":
    case "revoke-role":
      return { target: { self: target.self, ownerRoleUntouched: !target.holdsOwnerRole } };
    case "transfer":
      return {
        requiresOwner: true,
        target: {
          self: target.self,
          lifecycleAllowed: usableStatuses.includes(status),
        },
      };
  }
}
