import { queryOptions } from "@tanstack/react-query";
import type { z } from "zod";

import {
  companyOrganizationOperations as operations,
  companyQueryKey,
  requestCompanyOperation,
  sendCompanyCommand,
} from "@/shared/api";

export type Department = z.output<(typeof operations.department)["responses"]["200"]>;
export type DepartmentDraft = z.input<
  (typeof operations.createDepartment)["requestSchema"]
>["body"];
export type DepartmentPatch = z.input<
  (typeof operations.updateDepartment)["requestSchema"]
>["body"];

export type DepartmentMutation =
  | { kind: "create"; draft: DepartmentDraft }
  | { kind: "update"; id: string; patch: DepartmentPatch; draft: DepartmentDraft }
  | { kind: "remove"; id: string };

export function companyDepartmentQuery(userPublicId: string, departmentPublicId: string) {
  return queryOptions({
    queryKey: companyQueryKey(userPublicId, operations.department, departmentPublicId),
    queryFn: ({ signal }) =>
      requestCompanyOperation(operations.department, { params: { departmentPublicId } }, signal),
  });
}

/** Resolves to the saved Department, or null once it is deleted. */
export async function runDepartmentMutation(
  change: DepartmentMutation,
): Promise<Department | null> {
  switch (change.kind) {
    case "create":
      return requestCompanyOperation(operations.createDepartment, { body: change.draft });
    case "update":
      return requestCompanyOperation(operations.updateDepartment, {
        params: { departmentPublicId: change.id },
        body: change.patch,
      });
    case "remove":
      await sendCompanyCommand(operations.deleteDepartment, {
        params: { departmentPublicId: change.id },
      });
      return null;
  }
}
