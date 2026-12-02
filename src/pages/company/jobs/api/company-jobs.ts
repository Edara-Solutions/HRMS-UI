import { queryOptions } from "@tanstack/react-query";
import type { z } from "zod";
import {
  companyQueryKey,
  companyOrganizationOperations as operations,
  requestCompanyOperation,
  sendCompanyCommand,
} from "@/shared/api";

export type Job = z.output<(typeof operations.job)["responses"]["200"]>;
export type JobDraft = z.input<(typeof operations.createJob)["requestSchema"]>["body"];
export type JobPatch = z.input<(typeof operations.updateJob)["requestSchema"]>["body"];

export type JobMutation =
  | { kind: "create"; draft: JobDraft }
  | { kind: "update"; id: string; patch: JobPatch }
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
