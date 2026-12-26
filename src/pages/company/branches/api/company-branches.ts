import { queryOptions } from "@tanstack/react-query";
import type { z } from "zod";

import {
  companyOrganizationOperations as operations,
  companyQueryKey,
  requestCompanyOperation,
  sendCompanyCommand,
} from "@/shared/api";

export type Branch = z.output<(typeof operations.branch)["responses"]["200"]>;
export type BranchDraft = z.input<(typeof operations.createBranch)["requestSchema"]>["body"];
export type BranchPatch = z.input<(typeof operations.updateBranch)["requestSchema"]>["body"];

export type BranchMutation =
  | { kind: "create"; draft: BranchDraft }
  | { kind: "update"; id: string; patch: BranchPatch; draft: BranchDraft }
  | { kind: "remove"; id: string };

export function companyBranchQuery(userPublicId: string, branchPublicId: string) {
  return queryOptions({
    queryKey: companyQueryKey(userPublicId, operations.branch, branchPublicId),
    queryFn: ({ signal }) =>
      requestCompanyOperation(operations.branch, { params: { branchPublicId } }, signal),
  });
}

export async function runBranchMutation(change: BranchMutation): Promise<void> {
  switch (change.kind) {
    case "create":
      await requestCompanyOperation(operations.createBranch, { body: change.draft });
      return;
    case "update":
      await requestCompanyOperation(operations.updateBranch, {
        params: { branchPublicId: change.id },
        body: change.patch,
      });
      return;
    case "remove":
      await sendCompanyCommand(operations.deleteBranch, { params: { branchPublicId: change.id } });
      return;
  }
}

/** Gives every Branch one timezone (null: all keep the Company's); resolves to how many moved. */
export async function applyBranchTimeZone(timeZone: string | null): Promise<number> {
  const result = await requestCompanyOperation(operations.applyBranchTimeZone, {
    body: { timeZone },
  });
  return result.changed;
}
