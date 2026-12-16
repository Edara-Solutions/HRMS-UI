// Public consumers never enter the authenticated API segment's export graph.

export type { Request as PublicPlansRequest } from "@/generated/public/get-api-v1-public-plans";
export { ContractViolation } from "../api/contracts/contract-runtime";
export { executePublicRequest } from "../api/transport/public-api";

export async function loadPublicPlansContract() {
  return import("@/generated/public/get-api-v1-public-plans");
}
