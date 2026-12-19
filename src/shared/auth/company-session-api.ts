import type { SuccessResponse as CompanyRefreshResponse } from "@/generated/company/post-api-v1-company-auth-refresh";
import { operation as refreshOperation } from "@/generated/company/post-api-v1-company-auth-refresh";
import { companyApiClient } from "@/shared/api/transport/company-client";

import { executeOperationRequest } from "../api/transport/operation-request";
import { useCompanySession } from "./company-session";

export async function refreshCompanyTokens(refreshToken: string): Promise<CompanyRefreshResponse> {
  const companyPublicId = useCompanySession.getState().session?.user.companyPublicId;
  if (!companyPublicId) throw new Error("Company session scope is unavailable");
  const body = await executeOperationRequest(companyApiClient, refreshOperation, {
    body: { companyPublicId, refreshToken },
  });
  return refreshOperation.responses["200"].parse(body);
}
