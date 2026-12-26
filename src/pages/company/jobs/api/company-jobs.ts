import { queryOptions } from "@tanstack/react-query";

import {
  companyOrganizationOperations as operations,
  companyQueryKey,
  type OperationInput,
  type OperationResult,
  requestCompanyOperation,
  sendCompanyCommand,
} from "@/shared/api";

export type Job = OperationResult<typeof operations.job>;
export type JobDraft = OperationInput<typeof operations.createJob>["body"];
export type JobPatch = OperationInput<typeof operations.updateJob>["body"];

export type JobMutation =
  | { kind: "create"; draft: JobDraft }
  | { kind: "update"; id: string; patch: JobPatch; draft: JobDraft }
  | { kind: "remove"; id: string };

export function companyJobQuery(userPublicId: string, jobPublicId: string) {
  return queryOptions({
    queryKey: companyQueryKey(userPublicId, operations.job, jobPublicId),
    queryFn: ({ signal }) =>
      requestCompanyOperation(operations.job, { params: { jobPublicId } }, signal),
  });
}

export async function runJobMutation(change: JobMutation): Promise<void> {
  switch (change.kind) {
    case "create":
      await requestCompanyOperation(operations.createJob, { body: change.draft });
      return;
    case "update":
      await requestCompanyOperation(operations.updateJob, {
        params: { jobPublicId: change.id },
        body: change.patch,
      });
      return;
    case "remove":
      await sendCompanyCommand(operations.deleteJob, {
        params: { jobPublicId: change.id },
      });
      return;
    default:
      return;
  }
}
