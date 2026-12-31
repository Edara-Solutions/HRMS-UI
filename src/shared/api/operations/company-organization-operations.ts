import { operation as deleteBranch } from "@/generated/company/delete-api-v1-company-branches-branchpublicid";
import { operation as deleteDepartment } from "@/generated/company/delete-api-v1-company-departments-departmentpublicid";
import { operation as deleteJob } from "@/generated/company/delete-api-v1-company-jobs-jobpublicid";
import { operation as deleteLevel } from "@/generated/company/delete-api-v1-company-levels-levelpublicid";
import { operation as deleteShift } from "@/generated/company/delete-api-v1-company-shifts-shiftpublicid";
import { operation as activation } from "@/generated/company/get-api-v1-company-activation";
import { operation as listBranches } from "@/generated/company/get-api-v1-company-branches";
import { operation as branch } from "@/generated/company/get-api-v1-company-branches-branchpublicid";
import { operation as listDepartments } from "@/generated/company/get-api-v1-company-departments";
import { operation as department } from "@/generated/company/get-api-v1-company-departments-departmentpublicid";
import { operation as holidays } from "@/generated/company/get-api-v1-company-holidays";
import { operation as listJobs } from "@/generated/company/get-api-v1-company-jobs";
import { operation as job } from "@/generated/company/get-api-v1-company-jobs-jobpublicid";
import { operation as listLevels } from "@/generated/company/get-api-v1-company-levels";
import { operation as level } from "@/generated/company/get-api-v1-company-levels-levelpublicid";
import { operation as profile } from "@/generated/company/get-api-v1-company-profile";
import { operation as registry } from "@/generated/company/get-api-v1-company-registry";
import { operation as setup } from "@/generated/company/get-api-v1-company-setup";
import { operation as listShifts } from "@/generated/company/get-api-v1-company-shifts";
import { operation as shift } from "@/generated/company/get-api-v1-company-shifts-shiftpublicid";
import { operation as shiftHours } from "@/generated/company/get-api-v1-company-shifts-shiftpublicid-hours";
import { operation as subscription } from "@/generated/company/get-api-v1-company-subscription";
import { operation as updateBranch } from "@/generated/company/patch-api-v1-company-branches-branchpublicid";
import { operation as updateDepartment } from "@/generated/company/patch-api-v1-company-departments-departmentpublicid";
import { operation as updateJob } from "@/generated/company/patch-api-v1-company-jobs-jobpublicid";
import { operation as updateLevel } from "@/generated/company/patch-api-v1-company-levels-levelpublicid";
import { operation as updateProfile } from "@/generated/company/patch-api-v1-company-profile";
import { operation as renameShift } from "@/generated/company/patch-api-v1-company-shifts-shiftpublicid";
import { operation as createBranch } from "@/generated/company/post-api-v1-company-branches";
import { operation as createDepartment } from "@/generated/company/post-api-v1-company-departments";
import { operation as createHoliday } from "@/generated/company/post-api-v1-company-holidays";
import { operation as addHolidays } from "@/generated/company/post-api-v1-company-holidays-bulk";
import { operation as previewHolidays } from "@/generated/company/post-api-v1-company-holidays-bulk-preview";
import { operation as correctHoliday } from "@/generated/company/post-api-v1-company-holidays-corrections";
import { operation as previewHolidayCorrection } from "@/generated/company/post-api-v1-company-holidays-corrections-preview";
import { operation as cancelHoliday } from "@/generated/company/post-api-v1-company-holidays-holidaypublicid-cancel";
import { operation as previewHolidayCancel } from "@/generated/company/post-api-v1-company-holidays-holidaypublicid-cancel-preview";
import { operation as previewHolidayChange } from "@/generated/company/post-api-v1-company-holidays-holidaypublicid-preview";
import { operation as previewHoliday } from "@/generated/company/post-api-v1-company-holidays-preview";
import { operation as createJob } from "@/generated/company/post-api-v1-company-jobs";
import { operation as createLevel } from "@/generated/company/post-api-v1-company-levels";
import { operation as completeSetupStep } from "@/generated/company/post-api-v1-company-setup-steppublicid-complete";
import { operation as skipSetupStep } from "@/generated/company/post-api-v1-company-setup-steppublicid-skip";
import { operation as startSetupStep } from "@/generated/company/post-api-v1-company-setup-steppublicid-start";
import { operation as createShift } from "@/generated/company/post-api-v1-company-shifts";
import { operation as changeShiftHours } from "@/generated/company/post-api-v1-company-shifts-shiftpublicid-hours";
import { operation as cancelShiftHours } from "@/generated/company/post-api-v1-company-shifts-shiftpublicid-hours-hourspublicid-cancel";
import { operation as previewShiftHours } from "@/generated/company/post-api-v1-company-shifts-shiftpublicid-hours-preview";
import { operation as applyBranchTimeZone } from "@/generated/company/put-api-v1-company-branches-time-zone";
import { operation as changeHoliday } from "@/generated/company/put-api-v1-company-holidays-holidaypublicid";
import { operation as moveLevel } from "@/generated/company/put-api-v1-company-levels-levelpublicid-position";

import type { OperationResult } from "../contracts/operation-types";

export type CompanySetup = OperationResult<typeof setup>;

/** Generated Company organization operations. Pages own the queries and models built on them. */
export const companyOrganizationOperations = {
  addHolidays,
  previewHolidays,
  holidays,
  createHoliday,
  previewHoliday,
  changeHoliday,
  previewHolidayChange,
  cancelHoliday,
  previewHolidayCancel,
  correctHoliday,
  previewHolidayCorrection,
  registry,
  listBranches,
  listDepartments,
  branch,
  department,
  createBranch,
  createDepartment,
  updateBranch,
  applyBranchTimeZone,
  updateDepartment,
  deleteBranch,
  deleteDepartment,
  listJobs,
  job,
  createJob,
  updateJob,
  deleteJob,
  listLevels,
  level,
  createLevel,
  updateLevel,
  deleteLevel,
  moveLevel,
  listShifts,
  shift,
  createShift,
  renameShift,
  deleteShift,
  shiftHours,
  changeShiftHours,
  previewShiftHours,
  cancelShiftHours,
  activation,
  subscription,
  profile,
  updateProfile,
  setup,
  startSetupStep,
  completeSetupStep,
  skipSetupStep,
};
