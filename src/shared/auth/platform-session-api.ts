import type { SuccessResponse as PlatformRefreshResponse } from "@/generated/platform/post-api-v1-platform-auth-refresh";
import { operation as refreshOperation } from "@/generated/platform/post-api-v1-platform-auth-refresh";
import { platformApiClient } from "@/shared/api/transport/platform-client";

import { executeOperationRequest } from "../api/transport/operation-request";

export async function refreshPlatformTokens(
  refreshToken: string,
): Promise<PlatformRefreshResponse> {
  const body = await executeOperationRequest(platformApiClient, refreshOperation, {
    body: { refreshToken },
  });
  return refreshOperation.responses["200"].parse(body);
}
