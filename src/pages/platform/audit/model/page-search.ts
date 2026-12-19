import { z } from "zod";

import { auditPageSize } from "@/features/audit-filters";

import type { PlatformAuditEventType } from "../api/audit";
import { platformAuditEventTypes } from "../api/audit";

const platformEventTypes = new Set<string>(platformAuditEventTypes);

// A filtered trail has to be shareable and back-button-safe, so every filter is search state.
// The event types are narrowed to the ones this contract admits: a link carrying anything
// else would be answered with a 400 rather than a page.
export const pageSearchSchema = z.object({
  cursor: z.string().max(500).optional().catch(undefined),
  limit: z.coerce.number().int().min(1).max(100).catch(auditPageSize),
  companyPublicId: z.string().uuid().optional().catch(undefined),
  scope: z.enum(["PLATFORM", "COMPANY"]).optional().catch(undefined),
  occurredFrom: z.string().datetime({ offset: true }).optional().catch(undefined),
  occurredTo: z.string().datetime({ offset: true }).optional().catch(undefined),
  actorPublicId: z.string().uuid().optional().catch(undefined),
  traceId: z.string().min(1).max(64).optional().catch(undefined),
  outcome: z.enum(["SUCCESS", "FAILURE"]).optional().catch(undefined),
  view: z.enum(["table", "timeline"]).optional().catch(undefined),
  lens: z.enum(["chronological", "person", "entity"]).optional().catch(undefined),
  eventType: z
    .array(z.string())
    .transform((eventTypes: string[]): PlatformAuditEventType[] =>
      eventTypes.filter((eventType): eventType is PlatformAuditEventType =>
        platformEventTypes.has(eventType),
      ),
    )
    .optional()
    .catch(undefined),
});
