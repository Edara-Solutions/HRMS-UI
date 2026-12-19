import { z } from "zod";

import type { platformLeadOperations } from "@/shared/api";
import { defaultTablePageSize, tablePageSizeSchema } from "@/shared/config";
import { parseDateEdgeSearchValue } from "@/shared/lib/date-edge";

type Lead = z.output<(typeof platformLeadOperations.lead.responses)[200]>["lead"];
type LeadStatus = Lead["status"];
type LeadSource = Lead["source"];
type LeadSort = NonNullable<
  z.output<typeof platformLeadOperations.leads.requestSchema>["query"]["sort"]
>;

const leadStatuses = [
  "NEW",
  "NO_ANSWER",
  "WRONG_NUMBER",
  "CONTACTED",
  "FOLLOWING_UP",
  "QUALIFIED",
  "NOT_QUALIFIED",
  "NOT_INTERESTED",
  "DEMO_SCHEDULED",
  "WAITING_QUOTATION",
  "QUOTATION_SENT",
  "TRIAL_STARTED",
  "NEGOTIATION",
  "WON_CONVERTED",
  "LOST",
  "REJOINED",
] as const satisfies readonly LeadStatus[];

const leadSources = [
  "CRM",
  "LANDING_PAGE",
  "FACEBOOK",
  "GOOGLE",
  "LINKEDIN",
  "REFERRAL",
  "PARTNER",
  "OTHER",
] as const satisfies readonly LeadSource[];

const leadSorts = [
  "createdAtAsc",
  "createdAtDesc",
  "lastAttemptAtAsc",
  "lastAttemptAtDesc",
] as const satisfies readonly LeadSort[];

const dateEdgeSearchSchema = z.preprocess(
  parseDateEdgeSearchValue,
  z
    .object({
      date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      edgeDateType: z.enum(["inclusive", "exclusive"]),
    })
    .optional(),
);

export const pageSearchSchema = z.object({
  q: z
    .preprocess(
      (value) => (typeof value === "string" && value.trim() ? value.trim() : undefined),
      z.string().max(120).optional(),
    )
    .catch(undefined),
  status: z.enum(leadStatuses).optional().catch(undefined),
  source: z.enum(leadSources).optional().catch(undefined),
  country: z
    .preprocess(
      (value) => (typeof value === "string" && value.trim() ? value.trim() : undefined),
      z.string().max(120).optional(),
    )
    .catch(undefined),
  createdFrom: dateEdgeSearchSchema.catch(undefined),
  createdTo: dateEdgeSearchSchema.catch(undefined),
  isArchived: z
    .preprocess(
      (value) => (value === "true" ? true : value === "false" ? false : value),
      z.boolean().default(false),
    )
    .catch(false),
  sort: z.enum(leadSorts).optional().catch(undefined),
  page: z.coerce.number().int().min(1).catch(1),
  pageSize: tablePageSizeSchema.catch(defaultTablePageSize),
});
export type LeadsSearch = z.output<typeof pageSearchSchema>;
