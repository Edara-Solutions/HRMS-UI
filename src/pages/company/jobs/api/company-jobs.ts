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

/** Resolves to the saved Job, or null once it is deleted. */
export async function runJobMutation(change: JobMutation): Promise<Job | null> {
  switch (change.kind) {
    case "create":
      return requestCompanyOperation(operations.createJob, { body: change.draft });
    case "update":
      return requestCompanyOperation(operations.updateJob, {
        params: { jobPublicId: change.id },
        body: change.patch,
      });
    case "remove":
      await sendCompanyCommand(operations.deleteJob, {
        params: { jobPublicId: change.id },
      });
      return null;
    default:
      return null;
  }
}
