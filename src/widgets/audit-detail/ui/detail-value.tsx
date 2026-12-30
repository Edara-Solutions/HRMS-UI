import { useTranslation } from "react-i18next";

import { auditNamespace, humanizeAuditKey } from "@/features/audit-filters";
import type { SupportedLocale } from "@/shared/i18n";
import { formatCalendarDate } from "@/shared/lib/format-date";
import { formatInstant } from "@/shared/lib/format-instant";

import {
  type AuditTarget,
  isInstantKey,
  isRecord,
  isRecordedDay,
  isSourcedDay,
  type RecordedDay,
  type SourcedDay,
} from "../model/audit-detail";
import { auditEnumLabel, auditFieldLabel, isAuditEnumField } from "../model/audit-labels";

interface DetailValueProps {
  field: string;
  value: unknown;
  targets: AuditTarget[];
  locale: SupportedLocale;
}

// Changed fields that record a catalogue entry or a person as its public id.
const referenceFields: readonly string[] = [
  "branch",
  "department",
  "level",
  "job",
  "manager",
  "hr",
];
// Version 1 of an assignment change recorded a Level as free text, which stays readable.
// Closed sets the people screens already word.
const peopleEnumFields: readonly string[] = ["employmentType", "workLocation"];
const calendarDateShape = /^\d{4}-\d{2}-\d{2}$/;
const publicIdShape = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

function findTarget(value: unknown, targets: AuditTarget[]): AuditTarget | undefined {
  if (typeof value !== "string") return undefined;
  return targets.find((target) => target.publicId === value);
}

/** One recorded value, read through the name of its field. Lists and objects nest. */
export function DetailValue({ field, value, targets, locale }: DetailValueProps) {
  const { t } = useTranslation(auditNamespace);

  if (value === null || value === undefined || value === "") return <NoValue />;

  if (typeof value === "boolean") {
    return <span>{value ? t("chrome.yes") : t("chrome.no")}</span>;
  }

  if (typeof value === "string" && isInstantKey(field)) {
    // A day without a time is not an instant: no timezone may move it.
    const format = calendarDateShape.test(value) ? formatCalendarDate : formatInstant;
    return <span className="tabular-nums">{format(value, locale)}</span>;
  }

  if (field.endsWith("PublicId") || isReference(field, value)) {
    return <ReferenceValue field={field} value={value} targets={targets} />;
  }

  if (typeof value === "string") return <TextValue field={field} value={value} />;

  if (typeof value === "number") return <span>{String(value)}</span>;

  if (isSourcedDay(value)) return <SourcedDayValue value={value} />;

  if (isRecordedDay(value)) return <DaySummary day={value} />;

  if (Array.isArray(value)) {
    return <ListValue field={field} items={value} targets={targets} locale={locale} />;
  }

  if (isRecord(value)) return <RecordValue value={value} targets={targets} locale={locale} />;

  return <span className="text-[var(--color-text-faint)]">{t("chrome.unableToDisplay")}</span>;
}

function NoValue() {
  const { t } = useTranslation(auditNamespace);
  return <span className="text-[var(--color-text-faint)]">{t("chrome.none")}</span>;
}

function isReference(field: string, value: unknown): boolean {
  return referenceFields.includes(field) && typeof value === "string" && publicIdShape.test(value);
}

/** A public id after what it points at. */
function ReferenceValue({
  field,
  value,
  targets,
}: Pick<DetailValueProps, "field" | "value" | "targets">) {
  const { t } = useTranslation(auditNamespace);
  const target = findTarget(value, targets);
  const label = target ? humanizeAuditKey(target.targetType) : auditFieldLabel(t, field);
  return (
    <span>
      {label}{" "}
      <span className="font-mono text-[12px] text-[var(--color-text-muted)]">{String(value)}</span>
    </span>
  );
}

function TextValue({ field, value }: { field: string; value: string }) {
  const { t } = useTranslation(auditNamespace);
  const { t: tPeople } = useTranslation("people");

  if (peopleEnumFields.includes(field)) {
    const defaultValue = humanizeAuditKey(value);
    return <span>{tPeople(`${field}.${value}`, { defaultValue })}</span>;
  }

  if (isAuditEnumField(field)) return <span>{auditEnumLabel(t, field, value)}</span>;

  // Permission names and IDs are recorded codes, which read left to right in either language.
  if (/(?:actions|Actions|PublicIds)$/.test(field)) {
    return (
      <bdi dir="ltr" className="break-all font-mono text-[12px]">
        {value}
      </bdi>
    );
  }

  // The list a profile change records holds the names of the profile fields.
  if (field === "fields") return <ProfileFieldName field={value} />;

  return <span>{value}</span>;
}

function SourcedDayValue({ value }: { value: SourcedDay }) {
  const { t } = useTranslation(auditNamespace);
  const source = auditEnumLabel(t, "source", value.source);
  // With no day and no source, the source alone already says there was none.
  if (value.day === null && value.source === "NONE") return <span>{source}</span>;
  return (
    <span>
      {value.day === null ? <NoValue /> : <DaySummary day={value.day} />}
      {" · "}
      {source}
    </span>
  );
}

type NestedProps = Pick<DetailValueProps, "targets" | "locale">;

/** Each item's key: what it records, and which of its equals it is. */
function keyedItems(items: readonly unknown[]): { key: string; item: unknown }[] {
  const seen = new Map<string, number>();
  return items.map((item) => {
    const text = JSON.stringify(item);
    const occurrence = (seen.get(text) ?? 0) + 1;
    seen.set(text, occurrence);
    return { key: `${occurrence}-${text}`, item };
  });
}

function ListValue({
  field,
  items,
  ...nested
}: NestedProps & { field: string; items: readonly unknown[] }) {
  if (items.length === 0) return <NoValue />;
  // Numbered when the entries are compound, so each one can be told apart.
  const List = items.every(isRecord) ? "ol" : "ul";
  return (
    <List className={List === "ol" ? "list-decimal space-y-1 ps-5" : "space-y-1"}>
      {keyedItems(items).map(({ key, item }) => (
        <li key={key}>
          <DetailValue field={field} value={item} {...nested} />
        </li>
      ))}
    </List>
  );
}

function RecordValue({ value, ...nested }: NestedProps & { value: Record<string, unknown> }) {
  const { t } = useTranslation(auditNamespace);
  const entries = Object.entries(value);
  if (entries.length === 0) return <NoValue />;
  return (
    <dl className="space-y-1">
      {entries.map(([key, entry]) => {
        const compound = isCompound(entry);
        const words = emptyWords(value, key, entry);
        return (
          <div key={key} className={compound ? "space-y-1" : "flex flex-wrap gap-x-2"}>
            <dt className="text-[12px] font-medium text-[var(--color-text-muted)]">
              {auditFieldLabel(t, key)}
            </dt>
            <dd
              className={
                compound ? "border-s border-[var(--color-border)] ps-3" : "min-w-0 break-words"
              }
            >
              {words ? (
                <span>{t(words)}</span>
              ) : (
                <DetailValue field={key} value={entry} {...nested} />
              )}
            </dd>
          </div>
        );
      })}
    </dl>
  );
}

/** What an empty value of a recorded assignment says, where "none" would not tell. */
function emptyWords(record: Record<string, unknown>, key: string, entry: unknown) {
  if (entry !== null) return null;
  if (key === "endsOn") return "chrome.noEndDate";
  return key === "new" && "assignmentPublicId" in record ? "chrome.cancelled" : null;
}

/** Whether a value takes lines of its own under its label. */
function isCompound(value: unknown): boolean {
  if (Array.isArray(value)) return value.length > 0;
  return isRecord(value) && !isRecordedDay(value) && !isSourcedDay(value);
}

function ProfileFieldName({ field }: { field: string }) {
  const { t } = useTranslation("platform-people");
  return <span>{t(`field.${field}`, { defaultValue: humanizeAuditKey(field) })}</span>;
}

/** Hours that finish on the following day; midnight still closes the day it starts in. */
function endsNextDay({ start, end }: { start: string; end: string }): boolean {
  return end < start && end !== "00:00";
}

/** A day as one line: its kind, then its hours. */
function DaySummary({ day }: { day: RecordedDay }) {
  const { t } = useTranslation(auditNamespace);
  const { t: tShifts } = useTranslation("organization");
  return (
    <span>
      {auditEnumLabel(t, "kind", day.kind)}
      {day.periods?.map((period) => (
        <span key={`${period.start}-${period.end}`}>
          {" · "}
          <bdi dir="ltr" className="tabular-nums">
            {period.start}–{period.end}
          </bdi>
          {endsNextDay(period)
            ? `${tShifts("shifts.listSeparator")}${tShifts("shifts.endsNextDay")}`
            : null}
        </span>
      ))}
    </span>
  );
}
