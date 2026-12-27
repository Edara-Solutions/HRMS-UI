import { describe, expect, it } from "bun:test";

import { companyPeopleOperations as operations } from "@/shared/api";

import { companySessionFixture } from "../../../../test/audience-fixtures";
import {
  lastUsableOwner,
  otherOwner,
  peopleIds,
  personBody,
} from "../../../../test/company-people-fixtures";
import {
  buildPersonUpdate,
  deletedAssignmentsToReplace,
  isReactivation,
  mayBreakOwnerContinuity,
  personFormSchema,
  personTarget,
  returnDateProblem,
  statusOptionsFor,
  targetFacts,
  toPersonForm,
} from "./person";

const person = operations.user.responses["200"].parse(personBody(peopleIds.colleague));
const actor = companySessionFixture({ publicId: peopleIds.actor }).user;

describe("person update", () => {
  /**
   * @given An edited form with an emptied phone and a cleared Level.
   * @when The update is built.
   * @then It carries only those fields, both as null.
   */
  it("sends only edited allow-listed fields and clears optional text to null", () => {
    const values = { ...toPersonForm(person), phone: "", levelPublicId: null, firstName: "Omar" };
    expect(buildPersonUpdate(values, { phone: true, levelPublicId: true })).toEqual({
      phone: null,
      levelPublicId: null,
    });
  });

  /**
   * @given Every editable field marked as edited.
   * @when The update is built and extra fields are added to it.
   * @then Only allow-listed fields are present and the extras are refused.
   */
  it("cannot express Company, credential, role, Owner or deletion fields", () => {
    const update = buildPersonUpdate(toPersonForm(person), {
      firstName: true,
      lastName: true,
      email: true,
      employeeCode: true,
      phone: true,
      levelPublicId: true,
      hireDate: true,
      status: true,
      employmentType: true,
      workLocation: true,
    });
    expect(Object.keys(update).sort()).toEqual(
      [
        "email",
        "employeeCode",
        "employmentType",
        "firstName",
        "hireDate",
        "lastName",
        "levelPublicId",
        "phone",
        "status",
        "workLocation",
      ].sort(),
    );
    expect(
      operations.updateUser.requestSchema.safeParse({
        params: { publicId: person.publicId },
        body: { ...update, companyPublicId: "x", password: "x", rolePublicId: "x", isOwner: true },
      }).success,
    ).toBe(false);
  });
});

describe("target predicates", () => {
  it("reads Owner standing from the person's backend eligibility and self from the session", () => {
    const owner = operations.user.responses["200"].parse(
      personBody(peopleIds.owner, lastUsableOwner),
    );
    expect(personTarget(actor, owner)).toEqual({
      self: false,
      holdsOwnerRole: true,
      isLastUsableOwner: true,
    });
    expect(personTarget(actor, person)).toEqual({
      self: false,
      holdsOwnerRole: false,
      isLastUsableOwner: false,
    });
    const self = operations.user.responses["200"].parse(personBody(peopleIds.actor));
    expect(personTarget(actor, self).self).toBe(true);
  });

  it("keeps self, Owner role, last usable Owner and Owner-only transfer as distinct facts", () => {
    const colleague = { self: false, holdsOwnerRole: false, isLastUsableOwner: false };
    const lastOwner = { self: false, ...lastUsableOwner.ownerContinuity };
    const secondOwner = { self: false, ...otherOwner.ownerContinuity };
    expect(targetFacts({ ...colleague, self: true }, "ACTIVE", "password-reset")).toEqual({
      target: { self: true },
    });
    expect(targetFacts(lastOwner, "ACTIVE", "delete")).toEqual({
      target: { self: false, usableOwnerRemains: false },
    });
    expect(targetFacts(secondOwner, "SUSPENDED", "delete")).toEqual({
      target: { self: false, usableOwnerRemains: true },
    });
    expect(targetFacts(secondOwner, "SUSPENDED", "revoke-role")).toEqual({
      target: { self: false, ownerRoleUntouched: false },
    });
    expect(targetFacts(colleague, "ACTIVE", "transfer")).toEqual({
      requiresOwner: true,
      target: { self: false, lifecycleAllowed: true },
    });
    expect(targetFacts(colleague, "SUSPENDED", "transfer")).toEqual({
      requiresOwner: true,
      target: { self: false, lifecycleAllowed: false },
    });
  });

  it("offers the last usable Owner only working statuses", () => {
    const owner = operations.user.responses["200"].parse(
      personBody(peopleIds.owner, lastUsableOwner),
    );
    expect(statusOptionsFor(personTarget(actor, owner))).toEqual([
      "ACTIVE",
      "ONBOARDING",
      "PROBATION",
    ]);
    expect(statusOptionsFor(personTarget(actor, person))).toHaveLength(6);
  });

  it("attributes a refusal to Owner continuity only for writes that can trigger it", () => {
    const owner = personTarget(
      actor,
      operations.user.responses["200"].parse(personBody(peopleIds.owner, otherOwner)),
    );
    const colleague = personTarget(actor, person);
    expect(mayBreakOwnerContinuity(owner, { kind: "delete" })).toBe(true);
    expect(mayBreakOwnerContinuity(owner, { kind: "update", status: "TERMINATED" })).toBe(true);
    expect(mayBreakOwnerContinuity(owner, { kind: "update", status: "PROBATION" })).toBe(false);
    expect(mayBreakOwnerContinuity(owner, { kind: "update" })).toBe(false);
    expect(mayBreakOwnerContinuity(colleague, { kind: "delete" })).toBe(false);
  });

  it("offers a reissued invitation only to an employee who has not activated", () => {
    const colleague = { self: false, holdsOwnerRole: false, isLastUsableOwner: false };
    expect(targetFacts(colleague, "ONBOARDING", "invitation")).toEqual({
      target: { self: false, lifecycleAllowed: true },
    });
    expect(targetFacts(colleague, "ACTIVE", "invitation")).toEqual({
      target: { self: false, lifecycleAllowed: false },
    });
  });
});

describe("rehire rule", () => {
  const job = {
    publicId: "c1a2b3c4-d5e6-4f70-8a91-b2c3d4e5f607",
    name: "Fax Operator",
    nameLanguage: "en" as const,
    secondName: null,
  };
  const former = operations.user.responses["200"].parse(
    personBody(peopleIds.colleague, {
      status: "RESIGNED",
      terminationDate: "2026-06-30",
      jobPublicId: job.publicId,
      job: { ...job, deleted: true },
    }),
  );

  it("treats only former-to-current moves as reactivation", () => {
    expect(isReactivation("RESIGNED", "ACTIVE")).toBe(true);
    expect(isReactivation("TERMINATED", "SUSPENDED")).toBe(true);
    expect(isReactivation("RESIGNED", "TERMINATED")).toBe(false);
    expect(isReactivation("ACTIVE", "PROBATION")).toBe(false);
  });

  it("asks for a replacement only while reactivating with the deleted job still held", () => {
    const values = toPersonForm(former);
    const reactivate = { ...values, status: "ACTIVE" as const };
    expect(deletedAssignmentsToReplace(former, reactivate)).toEqual(["jobPublicId"]);
    expect(deletedAssignmentsToReplace(former, { ...reactivate, jobPublicId: null })).toEqual([]);
    expect(deletedAssignmentsToReplace(former, { ...values, status: "TERMINATED" })).toEqual([]);
    const activeJob = { ...former, job: { ...job, deleted: false } };
    expect(deletedAssignmentsToReplace(activeJob, reactivate)).toEqual([]);
  });

  /**
   * @given A former employee still holds a deleted branch, department and job.
   * @when Their status is set back to Active.
   * @then All three fields ask for a replacement, and a cleared field stops asking.
   */
  it("asks for every deleted branch, department and job the person still holds", () => {
    const branch = {
      publicId: "d1a2b3c4-d5e6-4f70-8a91-b2c3d4e5f607",
      name: "Port Said Office",
      nameLanguage: "en" as const,
      secondName: null,
    };
    const department = {
      publicId: "e1a2b3c4-d5e6-4f70-8a91-b2c3d4e5f607",
      name: "Telex Room",
      nameLanguage: "en" as const,
      secondName: null,
    };
    const holdsAll = {
      ...former,
      branchPublicId: branch.publicId,
      branch: { ...branch, deleted: true },
      departmentPublicId: department.publicId,
      department: { ...department, deleted: true },
    };
    const reactivate = { ...toPersonForm(holdsAll), status: "ACTIVE" as const };
    expect(deletedAssignmentsToReplace(holdsAll, reactivate)).toEqual([
      "branchPublicId",
      "departmentPublicId",
      "jobPublicId",
    ]);
    expect(
      deletedAssignmentsToReplace(holdsAll, {
        ...reactivate,
        branchPublicId: null,
        jobPublicId: null,
      }),
    ).toEqual(["departmentPublicId"]);
  });

  it("clears the termination date in the same update that reactivates", () => {
    const values = { ...toPersonForm(former), status: "ACTIVE" as const, jobPublicId: null };
    expect(buildPersonUpdate(values, { status: true, jobPublicId: true }, former)).toEqual({
      status: "ACTIVE",
      terminationDate: null,
      jobPublicId: null,
    });
  });
});

describe("leaving the Company", () => {
  it("requires a termination date only for a former status", () => {
    const values = toPersonForm(person);
    expect(personFormSchema.safeParse({ ...values, status: "RESIGNED" }).success).toBe(false);
    expect(
      personFormSchema.safeParse({ ...values, status: "TERMINATED", terminationDate: "2026-10-31" })
        .success,
    ).toBe(true);
    expect(personFormSchema.safeParse({ ...values, status: "SUSPENDED" }).success).toBe(true);
  });

  it("sends the termination date with a move to a former status", () => {
    const values = {
      ...toPersonForm(person),
      status: "RESIGNED" as const,
      terminationDate: "2026-10-31",
    };
    expect(buildPersonUpdate(values, { status: true, terminationDate: true }, person)).toEqual({
      status: "RESIGNED",
      terminationDate: "2026-10-31",
    });
  });

  it("drops a date typed for a former status once the status goes back to current", () => {
    const values = {
      ...toPersonForm(person),
      status: "ACTIVE" as const,
      terminationDate: "2026-10-31",
    };
    expect(buildPersonUpdate(values, { terminationDate: true }, person)).toEqual({});
  });
});

describe("employment periods", () => {
  const leftIn2025 = operations.user.responses["200"].parse(
    personBody(peopleIds.colleague, {
      status: "RESIGNED",
      terminationDate: "2025-03-31",
      terminationNote: "Moved abroad",
    }),
  );

  it("sends the leaving note with a move to a former status", () => {
    const values = {
      ...toPersonForm(person),
      status: "TERMINATED" as const,
      terminationDate: "2026-10-31",
      terminationNote: "Contract ended",
    };
    expect(
      buildPersonUpdate(
        values,
        { status: true, terminationDate: true, terminationNote: true },
        person,
      ),
    ).toEqual({
      status: "TERMINATED",
      terminationDate: "2026-10-31",
      terminationNote: "Contract ended",
    });
  });

  it("never sends a leaving note for someone who stays a current employee", () => {
    const values = { ...toPersonForm(person), terminationNote: "Typed by mistake" };
    expect(buildPersonUpdate(values, { terminationNote: true }, person)).toEqual({});
  });

  it("sends an emptied note as no note", () => {
    const values = { ...toPersonForm(leftIn2025), terminationNote: "  " };
    expect(buildPersonUpdate(values, { terminationNote: true }, leftIn2025)).toEqual({
      terminationNote: null,
    });
  });

  it("asks a returning employee for a hire date after they left", () => {
    const returning = { ...toPersonForm(leftIn2025), status: "ACTIVE" as const };
    expect(returnDateProblem(leftIn2025, returning)).toBe("returnDate");
    expect(returnDateProblem(leftIn2025, { ...returning, hireDate: "2025-03-31" })).toBe(
      "returnDate",
    );
    expect(returnDateProblem(leftIn2025, { ...returning, hireDate: "2025-09-01" })).toBeNull();
    expect(
      returnDateProblem(
        { ...leftIn2025, terminationDate: null },
        { ...returning, hireDate: "2025-09-01" },
      ),
    ).toBe("leavingDateMissing");
  });

  it("sends the return date with the move back to a current status", () => {
    const values = {
      ...toPersonForm(leftIn2025),
      status: "ACTIVE" as const,
      hireDate: "2025-09-01",
    };
    expect(buildPersonUpdate(values, { status: true, hireDate: true }, leftIn2025)).toEqual({
      status: "ACTIVE",
      hireDate: "2025-09-01",
      terminationDate: null,
    });
  });

  it("keeps the hire date required", () => {
    expect(personFormSchema.safeParse({ ...toPersonForm(person), hireDate: "" }).success).toBe(
      false,
    );
  });
});
