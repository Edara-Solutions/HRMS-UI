import {
  ContractViolation,
  platformLeadOperations as operations,
  requestPlatformOperation,
} from "@/shared/api";

export function createLead(body: unknown) {
  return requestPlatformOperation(operations.create, { body });
}

export async function updateLead(publicId: string, body: unknown) {
  const result = await requestPlatformOperation(operations.update, {
    params: { publicId },
    body,
  });
  if (result.lead.publicId !== publicId)
    throw new ContractViolation({
      audience: "platform",
      key: operations.update.key,
      phase: "response",
      status: 200,
    });
  return result;
}
