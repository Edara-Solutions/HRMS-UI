import { useTranslation } from "react-i18next";
import type { z } from "zod";

import type { companyPeopleOperations } from "@/shared/api";
import { usePreferencesStore } from "@/shared/config";
import { formatCalendarDate } from "@/shared/lib/format-date";
import { Badge } from "@/shared/ui/badge";

type Period = z.output<
  (typeof companyPeopleOperations)["userEmploymentPeriods"]["responses"]["200"]
>["items"][number];

/** One Employment Period as either reader sees it; the employee's own view carries no note. */
export type EmploymentStint = Pick<Period, "publicId" | "startDate" | "endDate" | "endReason"> &
  Partial<Pick<Period, "note">>;

interface EmploymentHistoryListProps {
  stints: readonly EmploymentStint[];
}

/** Each stint with the Company, newest first as the server orders them. */
export function EmploymentHistoryList({ stints }: EmploymentHistoryListProps) {
  const { t } = useTranslation("people");
  const locale = usePreferencesStore((state) => state.locale);
  if (stints.length === 0)
    return <p className="text-sm text-[var(--color-text-muted)]">{t("employment.empty")}</p>;
  return (
    <ul className="divide-y divide-[var(--color-border)] text-sm">
      {stints.map((stint) => (
        <li key={stint.publicId} className="space-y-1 py-3 first:pt-0 last:pb-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-medium tabular-nums">
              {formatCalendarDate(stint.startDate, locale)} –{" "}
              {stint.endDate ? formatCalendarDate(stint.endDate, locale) : t("employment.present")}
            </span>
            {stint.endReason && <Badge>{t(`status.${stint.endReason}`)}</Badge>}
          </div>
          {stint.note && (
            <p className="whitespace-pre-line break-words text-[var(--color-text-muted)]">
              {stint.note}
            </p>
          )}
        </li>
      ))}
    </ul>
  );
}
