import { queryOptions } from "@tanstack/react-query";

import {
  companyOrganizationOperations as operations,
  companyQueryKey,
  type OperationInput,
  type OperationResult,
  requestCompanyOperation,
  sendCompanyCommand,
} from "@/shared/api";

export type Level = OperationResult<typeof operations.listLevels>["items"][number];
export type LevelDraft = OperationInput<typeof operations.createLevel>["body"];
export type LevelPatch = OperationInput<typeof operations.updateLevel>["body"];

export type LevelMutation =
  | { kind: "create"; draft: LevelDraft }
  | { kind: "update"; id: string; patch: LevelPatch; draft: LevelDraft }
  | { kind: "remove"; id: string };

export function companyLevelQuery(userPublicId: string, levelPublicId: string) {
  return queryOptions({
    queryKey: companyQueryKey(userPublicId, operations.level, levelPublicId),
    queryFn: ({ signal }) =>
      requestCompanyOperation(operations.level, { params: { levelPublicId } }, signal),
  });
}

/** The saved record, or null after a delete. */
export async function runLevelMutation(change: LevelMutation) {
  switch (change.kind) {
    case "create":
      return requestCompanyOperation(operations.createLevel, { body: change.draft });
    case "update":
      return requestCompanyOperation(operations.updateLevel, {
        params: { levelPublicId: change.id },
        body: change.patch,
      });
    case "remove":
      await sendCompanyCommand(operations.deleteLevel, {
        params: { levelPublicId: change.id },
      });
      return null;
    default:
      return null;
  }
}
