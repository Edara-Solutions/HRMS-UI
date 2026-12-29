import { type AuditTranslate, humanizeAuditKey } from "@/features/audit-filters";

import { auditEnumFields } from "./audit-enum-fields";

const enumFields = new Set(auditEnumFields);
// Closed in some events and typed by a person in others, so an unknown value is not reworded.
const freeTextFields: ReadonlySet<string> = new Set(["source"]);

/**
 * The authored label for a payload field. The key set is generated from the contract and
 * gated by `openapi:check`, so a bare `field.taxNumber` on screen means a key was lost.
 */
export function auditFieldLabel(t: AuditTranslate, field: string): string {
  return t(`field.${field}`);
}

/** Whether the contract closes this field to a fixed set of values. */
export function isAuditEnumField(field: string): boolean {
  return enumFields.has(field);
}

/**
 * The words for a closed-enum value. Values derive — `IN_PROGRESS` reads as "In progress"
 * — so a value the contract adds later never renders as a raw token; the namespace carries
 * an override only where the derived form misleads. A free-text field keeps it as recorded.
 */
export function auditEnumLabel(t: AuditTranslate, field: string, value: string): string {
  const defaultValue = freeTextFields.has(field) ? value : humanizeAuditKey(value);
  return t(`enum.${field}.${value}`, { defaultValue });
}
