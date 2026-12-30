import type { CatalogAuditTarget } from "./audit-catalog";

export type AuditTarget = CatalogAuditTarget;

export type AuditDetailKind = "field-diff" | "changed-field-list" | "scalar-bag";

export interface FieldChange {
  field: string;
  before: unknown;
  after: unknown;
}

export interface Transition {
  beforeKey: string;
  afterKey: string;
  before: unknown;
  after: unknown;
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function isFieldDiff(
  details: Record<string, unknown>,
): details is { changes: FieldChange[] } {
  return (
    Array.isArray(details.changes) &&
    details.changes.every(
      (change) =>
        isRecord(change) &&
        typeof change.field === "string" &&
        "before" in change &&
        "after" in change,
    )
  );
}

export function isChangedFieldList(
  details: Record<string, unknown>,
): details is { changedFields: string[] } {
  return (
    Array.isArray(details.changedFields) &&
    details.changedFields.every((field) => typeof field === "string")
  );
}

export function getAuditDetailKind(details: Record<string, unknown>): AuditDetailKind {
  if (isFieldDiff(details)) return "field-diff";
  if (isChangedFieldList(details)) return "changed-field-list";
  return "scalar-bag";
}

function lowerFirst(value: string): string {
  return value.charAt(0).toLowerCase() + value.slice(1);
}

/** A `changes` object of `{ previous, current }` pairs, one for each field that moved. */
function isChangeSet(
  value: unknown,
): value is Record<string, { previous: unknown; current: unknown }> {
  return (
    isRecord(value) &&
    Object.values(value).every(
      (change) => isRecord(change) && "previous" in change && "current" in change,
    )
  );
}

export function collectTransitions(details: Record<string, unknown>): {
  transitions: Transition[];
  consumedKeys: Set<string>;
} {
  const transitions: Transition[] = [];
  const consumedKeys = new Set<string>();

  if (isChangeSet(details.changes)) {
    consumedKeys.add("changes");
    for (const [field, { previous, current }] of Object.entries(details.changes))
      transitions.push({
        beforeKey: `previous ${field}`,
        afterKey: field,
        before: previous,
        after: current,
      });
  }

  for (const [beforeKey, before] of Object.entries(details)) {
    const match = /^(previous|before|from)([A-Z].+)$/.exec(beforeKey);
    if (!match) continue;

    const prefix = match[1];
    const suffix = match[2];
    const afterKey =
      prefix === "previous"
        ? lowerFirst(suffix)
        : `${prefix === "before" ? "after" : "to"}${suffix}`;
    if (!(afterKey in details)) continue;

    const after = details[afterKey];
    consumedKeys.add(beforeKey);
    // An unchanged pair stays as one plain value, which names the entry; an empty one says nothing.
    if (before === after) {
      if (after === null) consumedKeys.add(afterKey);
      continue;
    }
    transitions.push({ beforeKey, afterKey, before, after });
    consumedKeys.add(afterKey);
  }

  return { transitions, consumedKeys };
}

/** A field holding an instant or a calendar date, such as `createdAt`, `date` or `startsOn`. */
export function isInstantKey(key: string): boolean {
  return (
    /(?:At|Date|On)$/.test(key) ||
    key === "date" ||
    key === "cancelledDayChanges" ||
    key === "effectiveFrom" ||
    key === "effectiveUntil"
  );
}

/** One recorded day of work or rest. */
export interface RecordedDay {
  kind: string;
  periods?: { start: string; end: string }[];
}

/** A recorded day together with where it came from; `day` is null where there was none. */
export interface SourcedDay {
  source: string;
  day: RecordedDay | null;
}

function isPeriod(value: unknown): boolean {
  return isRecord(value) && typeof value.start === "string" && typeof value.end === "string";
}

export function isRecordedDay(value: unknown): value is RecordedDay {
  return (
    isRecord(value) &&
    typeof value.kind === "string" &&
    Object.keys(value).every((key) => key === "kind" || key === "periods") &&
    (value.periods === undefined || (Array.isArray(value.periods) && value.periods.every(isPeriod)))
  );
}

export function isSourcedDay(value: unknown): value is SourcedDay {
  return (
    isRecord(value) &&
    Object.keys(value).length === 2 &&
    typeof value.source === "string" &&
    (value.day === null || isRecordedDay(value.day))
  );
}
