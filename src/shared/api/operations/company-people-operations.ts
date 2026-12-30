import { z } from "zod";

import { operation as deleteRole } from "@/generated/company/delete-api-v1-company-roles-publicid";
import { operation as deleteUsers } from "@/generated/company/delete-api-v1-company-users-bulk";
import { operation as deleteUser } from "@/generated/company/delete-api-v1-company-users-publicid";
import { operation as revokeUserRole } from "@/generated/company/delete-api-v1-company-users-publicid-role";
import { operation as revokeUserSession } from "@/generated/company/delete-api-v1-company-users-publicid-sessions-sessionpublicid";
import { operation as permissionCatalogue } from "@/generated/company/get-api-v1-company-permissions";
import { operation as roles } from "@/generated/company/get-api-v1-company-roles";
import { operation as role } from "@/generated/company/get-api-v1-company-roles-publicid";
import { operation as peopleSchedules } from "@/generated/company/get-api-v1-company-shift-assignments-people";
import { operation as users } from "@/generated/company/get-api-v1-company-users";
import { operation as employeeCode } from "@/generated/company/get-api-v1-company-users-generate-code";
import { operation as user } from "@/generated/company/get-api-v1-company-users-publicid";
import { operation as userAssignments } from "@/generated/company/get-api-v1-company-users-publicid-assignments";
import { operation as userEmploymentPeriods } from "@/generated/company/get-api-v1-company-users-publicid-employment-periods";
import { operation as userRole } from "@/generated/company/get-api-v1-company-users-publicid-role";
import { operation as userSessions } from "@/generated/company/get-api-v1-company-users-publicid-sessions";
import { operation as updateRole } from "@/generated/company/patch-api-v1-company-roles-publicid";
import { operation as updateUsers } from "@/generated/company/patch-api-v1-company-users-bulk";
import { operation as updateUser } from "@/generated/company/patch-api-v1-company-users-publicid";
import { operation as createRole } from "@/generated/company/post-api-v1-company-roles";
import { operation as transferOwnership } from "@/generated/company/post-api-v1-company-roles-transfer-ownership";
import { operation as bulkAssignShiftContract } from "@/generated/company/post-api-v1-company-shift-assignments-bulk";
import { operation as previewBulkShiftContract } from "@/generated/company/post-api-v1-company-shift-assignments-bulk-preview";
import { operation as createUser } from "@/generated/company/post-api-v1-company-users";
import { operation as createUsers } from "@/generated/company/post-api-v1-company-users-bulk";
import { operation as reissueInvitation } from "@/generated/company/post-api-v1-company-users-publicid-invitation";
import { operation as resetUserPassword } from "@/generated/company/post-api-v1-company-users-publicid-password-reset";
import { operation as assignUserRole } from "@/generated/company/post-api-v1-company-users-publicid-role";
import { operation as assignShift } from "@/generated/company/post-api-v1-company-users-publicid-shift-assignments";
import { operation as previewShiftAssignment } from "@/generated/company/post-api-v1-company-users-publicid-shift-assignments-preview";
import { operation as replaceRolePermissions } from "@/generated/company/put-api-v1-company-roles-publicid-permissions";

import { defineOperation } from "../contracts/contract-runtime";

/** Generated Company people and access-control operations. Pages own the workflows built on them. */
/**
 * A reason this build does not know must not cost the whole answer, so a refused person takes any
 * code, and whatever is sent along with it is dropped.
 */
const refusedPerson = bulkAssignShiftContract.responses["200"].shape.notAssigned.element
  .extend({ code: z.string() })
  .strip();
const notAssigned = z.array(refusedPerson);

const previewBulkShiftAssignment = defineOperation({
  ...previewBulkShiftContract,
  // Named here for the check of which operations the app reaches.
  key: "POST /api/v1/company/shift-assignments/bulk/preview",
  responses: {
    ...previewBulkShiftContract.responses,
    "200": previewBulkShiftContract.responses["200"].extend({ notAssigned }),
  },
});
const bulkAssignShift = defineOperation({
  ...bulkAssignShiftContract,
  key: "POST /api/v1/company/shift-assignments/bulk",
  responses: {
    ...bulkAssignShiftContract.responses,
    "200": bulkAssignShiftContract.responses["200"].extend({ notAssigned }),
  },
});

export const companyPeopleOperations = {
  users,
  user,
  employeeCode,
  createUser,
  createUsers,
  updateUser,
  updateUsers,
  deleteUser,
  deleteUsers,
  reissueInvitation,
  resetUserPassword,
  userSessions,
  userEmploymentPeriods,
  userAssignments,
  revokeUserSession,
  userRole,
  assignUserRole,
  revokeUserRole,
  roles,
  role,
  createRole,
  updateRole,
  deleteRole,
  replaceRolePermissions,
  permissionCatalogue,
  transferOwnership,
  peopleSchedules,
  previewShiftAssignment,
  assignShift,
  previewBulkShiftAssignment,
  bulkAssignShift,
};
