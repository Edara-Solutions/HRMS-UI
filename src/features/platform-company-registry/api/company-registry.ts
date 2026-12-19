import {
  ContractViolation,
  type OperationInput,
  platformCompanyOperations as operations,
  requestPlatformOperation,
} from "@/shared/api";

export function createCompany(body: OperationInput<typeof operations.create>["body"]) {
  return requestPlatformOperation(operations.create, { body });
}

export async function updateCompany(
  publicId: string,
  body: OperationInput<typeof operations.update>["body"],
) {
  const result = await requestPlatformOperation(operations.update, { params: { publicId }, body });
  if (result.publicId !== publicId)
    throw new ContractViolation({
      audience: "platform",
      key: operations.update.key,
      status: 200,
      phase: "response",
    });
  return result;
}
