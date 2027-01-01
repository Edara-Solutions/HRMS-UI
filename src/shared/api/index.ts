export type { OperationKey, OperationPermission, RefusalMode } from "@/generated/authorization";
export { operationAuthorization } from "@/generated/authorization";
export {
  isCompanyBlocked,
  useCompanyAccess,
  useCompanyMutationRecovery,
  useRecordRefusal,
} from "./access/company-access";
export {
  delegationOpenPermission,
  platformRootRoleName,
  rootReservedPermissions,
  usePlatformAccess,
  usePlatformMutationRecovery,
} from "./access/platform-access";
export { companyQueryClient } from "./cache/company-query-client";
export { platformQueryClient } from "./cache/platform-query-client";
export { queryClient } from "./cache/query-client";
export { ContractViolation } from "./contracts/contract-runtime";
export type { OperationInput, OperationResult } from "./contracts/operation-types";
export {
  type AppError,
  type LoginError,
  type LoginErrorKind,
  mapHttpStatusToAppError,
  mapLoginError,
  readBackendErrorMessage,
} from "./errors/error-mapper";
export { classifyMutationFailure, type MutationOutcome } from "./errors/mutation-outcome";
export {
  accessRequestOperations,
  accessSessionOperations,
  delegatedCompanyOperations,
} from "./operations/access-session-operations";
export { companyCommunicationsOperations } from "./operations/company-communications-operations";
export {
  type CompanySetup,
  companyOrganizationOperations,
} from "./operations/company-organization-operations";
export { companyPeopleOperations } from "./operations/company-people-operations";
export { companyScheduleOperations } from "./operations/company-schedule-operations";
export {
  companyNotificationOperations,
  platformNotificationOperations,
} from "./operations/notification-operations";
export { platformCommunicationsOperations } from "./operations/platform-communications-operations";
export { platformCompanyOperations } from "./operations/platform-company-operations";
export { platformLeadOperations } from "./operations/platform-lead-operations";
export { platformPeopleOperations } from "./operations/platform-people-operations";
export { platformPlanOperations } from "./operations/platform-plan-operations";
export {
  AudienceSessionChanged,
  requestAudienceOperation,
  sendAudienceCommand,
} from "./transport/audience-operation";
export { loadCompanyIdentity, loginCompany } from "./transport/company-api";
export { companyApiClient } from "./transport/company-client";
export {
  type CompanyOverview,
  companyAccessPolicyQuery,
  companyEmailReadinessQuery,
  companyOverviewQuery,
  companyQueryKey,
  companyReadQuery,
  requestCompanyOperation,
  sendCompanyCommand,
} from "./transport/company-operation";
export { apiBaseUrl } from "./transport/config";
export {
  delegatedQueryKey,
  requestDelegatedOperation,
  sendDelegatedCommand,
} from "./transport/delegated-operation";
export {
  executeOperationRequest,
  OperationRefusal,
  type WorkClash,
} from "./transport/operation-request";
export { readOperationResponse } from "./transport/operation-response";
export { loadPlatformIdentity, loginPlatform } from "./transport/platform-api";
export { delegatedApiClient, platformApiClient } from "./transport/platform-client";
export {
  type PlatformOverview,
  platformOverviewQuery,
  platformQueryKey,
  platformReadQuery,
  requestPlatformOperation,
  sendPlatformCommand,
} from "./transport/platform-operation";

export async function loadCompanyPasswordContract() {
  return import("@/generated/company/post-api-v1-company-me-password");
}

export async function loadPlatformPasswordContract() {
  return import("@/generated/platform/post-api-v1-platform-me-password");
}
