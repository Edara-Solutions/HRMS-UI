import { operation as deleteRole } from "@/generated/company/delete-api-v1-company-roles-publicid";
import { operation as deleteUsers } from "@/generated/company/delete-api-v1-company-users-bulk";
import { operation as deleteUser } from "@/generated/company/delete-api-v1-company-users-publicid";
import { operation as revokeUserRole } from "@/generated/company/delete-api-v1-company-users-publicid-role";
import { operation as revokeUserSession } from "@/generated/company/delete-api-v1-company-users-publicid-sessions-sessionpublicid";
import { operation as clearUserAddress } from "@/generated/company/delete-api-v1-company-users-userpublicid-address";
import { operation as permissionCatalogue } from "@/generated/company/get-api-v1-company-permissions";
import { operation as roles } from "@/generated/company/get-api-v1-company-roles";
import { operation as role } from "@/generated/company/get-api-v1-company-roles-publicid";
import { operation as peopleSchedules } from "@/generated/company/get-api-v1-company-shift-assignments-people";
import { operation as users } from "@/generated/company/get-api-v1-company-users";
import { operation as employeeCode } from "@/generated/company/get-api-v1-company-users-generate-code";
import { operation as user } from "@/generated/company/get-api-v1-company-users-publicid";
import { operation as userAssignments } from "@/generated/company/get-api-v1-company-users-publicid-assignments";
import { operation as listDayChanges } from "@/generated/company/get-api-v1-company-users-publicid-day-changes";
import { operation as userEmploymentPeriods } from "@/generated/company/get-api-v1-company-users-publicid-employment-periods";
import { operation as userRole } from "@/generated/company/get-api-v1-company-users-publicid-role";
import { operation as userSessions } from "@/generated/company/get-api-v1-company-users-publicid-sessions";
import { operation as listShiftAssignments } from "@/generated/company/get-api-v1-company-users-publicid-shift-assignments";
import { operation as userAddress } from "@/generated/company/get-api-v1-company-users-userpublicid-address";
import { operation as updateRole } from "@/generated/company/patch-api-v1-company-roles-publicid";
import { operation as updateUsers } from "@/generated/company/patch-api-v1-company-users-bulk";
import { operation as updateUser } from "@/generated/company/patch-api-v1-company-users-publicid";
import { operation as createRole } from "@/generated/company/post-api-v1-company-roles";
import { operation as transferOwnership } from "@/generated/company/post-api-v1-company-roles-transfer-ownership";
import { operation as bulkAssignShift } from "@/generated/company/post-api-v1-company-shift-assignments-bulk";
import { operation as previewBulkShiftAssignment } from "@/generated/company/post-api-v1-company-shift-assignments-bulk-preview";
import { operation as createUser } from "@/generated/company/post-api-v1-company-users";
import { operation as createUsers } from "@/generated/company/post-api-v1-company-users-bulk";
import { operation as correctDayChange } from "@/generated/company/post-api-v1-company-users-publicid-day-changes-corrections";
import { operation as previewDayCorrection } from "@/generated/company/post-api-v1-company-users-publicid-day-changes-corrections-preview";
import { operation as reissueInvitation } from "@/generated/company/post-api-v1-company-users-publicid-invitation";
import { operation as resetUserPassword } from "@/generated/company/post-api-v1-company-users-publicid-password-reset";
import { operation as assignUserRole } from "@/generated/company/post-api-v1-company-users-publicid-role";
import { operation as assignShift } from "@/generated/company/post-api-v1-company-users-publicid-shift-assignments";
import { operation as cancelShiftAssignment } from "@/generated/company/post-api-v1-company-users-publicid-shift-assignments-assignmentpublicid-cancel";
import { operation as previewCancellation } from "@/generated/company/post-api-v1-company-users-publicid-shift-assignments-assignmentpublicid-cancel-preview";
import { operation as correctAssignments } from "@/generated/company/post-api-v1-company-users-publicid-shift-assignments-corrections";
import { operation as previewCorrection } from "@/generated/company/post-api-v1-company-users-publicid-shift-assignments-corrections-preview";
import { operation as previewShiftAssignment } from "@/generated/company/post-api-v1-company-users-publicid-shift-assignments-preview";
import { operation as replaceRolePermissions } from "@/generated/company/put-api-v1-company-roles-publicid-permissions";
import { operation as setUserAddress } from "@/generated/company/put-api-v1-company-users-userpublicid-address";

/** Generated Company people and access-control operations. Pages own the workflows built on them. */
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
  userAddress,
  setUserAddress,
  clearUserAddress,
  assignShift,
  previewBulkShiftAssignment,
  bulkAssignShift,
  listShiftAssignments,
  listDayChanges,
  previewCancellation,
  cancelShiftAssignment,
  previewCorrection,
  correctAssignments,
  previewDayCorrection,
  correctDayChange,
};
