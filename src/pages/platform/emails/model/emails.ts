import { z } from "zod";

import { platformCommunicationsOperations as operations } from "@/shared/api";

import type { EmailPreview, EmailType, PreviewLocale } from "../api/emails";

export type PlatformEmailType = EmailType;
export type PlatformEmailPreview = EmailPreview;
export type PlatformPreviewLocale = PreviewLocale;

const testSendRequestSchema = operations.testSend.requestSchema;

export const testSendBodySchema = testSendRequestSchema.shape.body.extend({
  recipientEmail: z.string().trim().email(),
});

export type TestSendInput = z.infer<typeof testSendBodySchema>;

export function platformEmailTypes(types: readonly EmailType[]): EmailType[] {
  return types.filter((type) => type.context === "EDARA");
}

export function previewLocale(type: EmailType, preferred: PreviewLocale): PreviewLocale {
  return type.supportedLocales.includes(preferred) ? preferred : (type.supportedLocales[0] ?? "en");
}

export function criticalityLabel(
  criticality: "CRITICAL" | "OPERATIONAL",
  t: (key: string) => string,
): string {
  return t(`criticality.${criticality.toLowerCase()}`);
}

export function contextLabel(context: "EDARA" | "COMPANY", t: (key: string) => string): string {
  return t(`context.${context.toLowerCase()}`);
}
