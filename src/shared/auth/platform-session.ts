import type { SuccessResponse as PlatformMeUser } from "@/generated/platform/get-api-v1-platform-me";
import { responseSchemas as meSchemas } from "@/generated/platform/get-api-v1-platform-me";
import { responseSchemas as tokenSchemas } from "@/generated/platform/post-api-v1-platform-auth-login";
import { platformQueryClient } from "@/shared/api/cache/platform-query-client";

import { type AudienceSession, createAudienceSessionStore } from "./audience-session";
import { clearCredentialContext } from "./credential-context";

export type PlatformUser = PlatformMeUser;
export type PlatformSession = AudienceSession<PlatformUser>;

export const usePlatformSession = createAudienceSessionStore<PlatformUser>(
  "platform",
  "hrms-platform-session:v1",
  tokenSchemas["200"].extend({
    user: meSchemas["200"],
  }),
  () => {
    platformQueryClient.clear();
    clearCredentialContext("platform");
  },
);
