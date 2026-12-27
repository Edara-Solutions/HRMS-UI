import { useTranslation } from "react-i18next";
import type { z } from "zod";

import type { companyPeopleOperations } from "@/shared/api";
import { usePreferencesStore } from "@/shared/config";
import { entryName } from "@/shared/i18n";
import { cn } from "@/shared/lib/cn";
import { formatCalendarDate } from "@/shared/lib/format-date";
import { Badge } from "@/shared/ui/badge";
import { InfoTip } from "@/shared/ui/info-tip";
import { JobTitle } from "@/shared/ui/job-title";

/** One Organization Assignment as the history read returns it; `effectiveTo` is exclusive. */
export type AssignmentEntry = z.output<
  (typeof companyPeopleOperations)["userAssignments"]["responses"]["200"]
>["items"][number];

type Field =
  "branch" | "department" | "job" | "level" | "employmentType" | "workLocation" | "manager" | "hr";

const fields: readonly Field[] = [
  "branch",
  "department",
  "job",
  "level",
  "employmentType",
  "workLocation",
  "manager",
  "hr",
];

/** What a field holds, comparable across entries: a public id, or the value itself. */
function identityOf(entry: AssignmentEntry, field: Field): string | null {
  const value = entry[field];
  if (value === null) return null;
  return typeof value === "object" ? value.publicId : value;
}

/** The day before `date`: the last day an assignment ending (exclusively) on `date` applied. */
function dayBefore(date: string): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
}

interface AssignmentHistoryListProps {
  entries: readonly AssignmentEntry[];
  /** Dates read on another zone's calendar are labelled with it. */
  companyTimeZone: string;
}

/**
 * An employee's Organization Assignments, newest first as the server orders them. Each entry shows
 * every field, and the fields that changed from the entry before it stand out.
 */
export function AssignmentHistoryList({ entries, companyTimeZone }: AssignmentHistoryListProps) {
  const { t } = useTranslation("people");
  const locale = usePreferencesStore((state) => state.locale);
  if (entries.length === 0)
    return <p className="text-sm text-[var(--color-text-muted)]">{t("assignments.empty")}</p>;

  function display(entry: AssignmentEntry, field: Field) {
    const value = entry[field];
    if (value === null)
      return <span className="text-[var(--color-text-muted)]">{t("person.notSet")}</span>;
    if (field === "employmentType" || field === "workLocation")
      return t(`${field}.${String(value)}`);
    if (typeof value !== "object") return value;
    if ("name" in value)
      return (
        <span className="inline-flex flex-wrap items-center gap-1.5">
          {entryName(value, locale)}
          {value.deleted && <Badge>{t("assignments.deleted")}</Badge>}
        </span>
      );
    return (
      <span className="inline-flex flex-wrap items-center gap-1.5">
        {value.firstName} {value.lastName}
        {value.former && (
          <>
            <Badge>{t("reporting.former")}</Badge>
            <InfoTip label={t("reporting.formerHelpLabel")}>{t("reporting.formerHelp")}</InfoTip>
          </>
        )}
      </span>
    );
  }

  return (
    <ol className="divide-y divide-[var(--color-border)] text-sm">
      {entries.map((entry, index) => {
        const previous = entries[index + 1];
        return (
          <li key={entry.publicId} className="space-y-3 py-4 first:pt-0 last:pb-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-medium tabular-nums">
                {formatCalendarDate(entry.effectiveFrom, locale)} –{" "}
                {entry.effectiveTo
                  ? formatCalendarDate(dayBefore(entry.effectiveTo), locale)
                  : t("employment.present")}
              </span>
              {entry.timeZone !== companyTimeZone && (
                <span className="inline-flex items-center gap-1">
                  <Badge>
                    <span dir="ltr">{entry.timeZone}</span>
                  </Badge>
                  <InfoTip label={t("assignments.zoneHelpLabel")}>
                    {t("assignments.zoneHelp", { zone: entry.timeZone })}
                  </InfoTip>
                </span>
              )}
            </div>
            {(entry.level || entry.job) && (
              <p className="break-words font-medium">
                <JobTitle level={entry.level} job={entry.job} />
              </p>
            )}
            <dl className="grid gap-x-6 gap-y-2 sm:grid-cols-2">
              {fields.map((field) => {
                const changed =
                  previous !== undefined &&
                  identityOf(previous, field) !== identityOf(entry, field);
                return (
                  <div key={field} className="min-w-0">
                    <dt className="text-xs text-[var(--color-text-muted)]">
                      {t(`assignments.field.${field}`)}
                    </dt>
                    <dd
                      className={cn(
                        "break-words",
                        changed &&
                          "-mx-1.5 rounded-[var(--radius-sm)] bg-[var(--color-primary-soft)] px-1.5 font-medium",
                      )}
                    >
                      {display(entry, field)}
                      {changed && <span className="sr-only"> {t("assignments.changed")}</span>}
                    </dd>
                  </div>
                );
              })}
            </dl>
          </li>
        );
      })}
    </ol>
  );
}
