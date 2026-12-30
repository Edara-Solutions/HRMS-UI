import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { useShiftWords } from "@/features/company-shifts";
import { usePreferencesStore } from "@/shared/config";
import { entryName } from "@/shared/i18n";
import { cn } from "@/shared/lib/cn";
import { todayCalendarDate } from "@/shared/lib/format-date";
import { Badge } from "@/shared/ui/badge";

import type { HistoryEntry, PastAssignment, PastDayChange } from "../model/history";

const badges = {
  SCHEDULED: "primary",
  ACTIVE: "success",
  ENDED: "default",
  CANCELLED: "default",
  CORRECTED: "warn",
} as const;

/** How a record is named: its Shift and dates, or its date and that day's hours. */
export function useRecordWords() {
  const { t } = useTranslation("shift-assignments");
  const words = useShiftWords();
  const locale = usePreferencesStore((state) => state.locale);
  const shift = (record: PastAssignment) =>
    entryName(
      {
        name: record.shiftName,
        nameLanguage: record.shiftNameLanguage,
        secondName: record.shiftSecondName,
      },
      locale,
    );
  const dates = ({ startsOn, endsOn }: PastAssignment) =>
    endsOn === null
      ? t("history.from", { date: words.date(startsOn) })
      : endsOn === startsOn
        ? words.date(startsOn)
        : t("history.span", { from: words.date(startsOn), to: words.date(endsOn) });
  const day = ({ day }: Pick<PastDayChange, "day">) =>
    day.kind === "off" ? words.kind("off") : `${words.kind(day.kind)} ${words.hours(day)}`;
  return { shift, dates, day, date: words.date };
}

interface HistoryEntryProps {
  entry: HistoryEntry;
  /** What was made in a corrected record's place, when it has been read. */
  replacement: HistoryEntry | undefined;
  /** Whether this reader is shown why a record was corrected. */
  reasons: boolean;
  children?: ReactNode;
}

export function HistoryRecord({ entry, replacement, reasons, children }: HistoryEntryProps) {
  const { t } = useTranslation("shift-assignments");
  const words = useRecordWords();
  const { record } = entry;
  const { corrected, addedByCorrection } = record;
  const gone = record.state === "CANCELLED" || record.state === "CORRECTED";
  const on = (at: string) => words.date(todayCalendarDate(undefined, new Date(at)));
  const why = (reason: string | null | undefined) =>
    reasons && reason ? (
      <span className="block break-words">
        {t("history.reason")} <bdi>{reason}</bdi>
      </span>
    ) : null;

  function replaced() {
    if (!corrected) return null;
    const date = on(corrected.at);
    if (!corrected.replacedByPublicId) return t("history.removed", { date });
    if (!replacement) return t("history.replaced", { date });
    const what =
      replacement.kind === "shift"
        ? `${words.shift(replacement.record)}, ${words.dates(replacement.record)}`
        : words.day(replacement.record);
    return t("history.replacedBy", { date, what });
  }

  return (
    <li className="space-y-2 px-3 py-2.5">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          {entry.kind === "shift" ? (
            <>
              <p className={cn("text-[13px] break-words", gone ? "line-through" : "font-semibold")}>
                <bdi>{words.shift(entry.record)}</bdi>
              </p>
              <p className="text-xs text-[var(--color-text-muted)]">{words.dates(entry.record)}</p>
              {!gone && entry.record.endsOn !== entry.record.chosenEndsOn && (
                <p className="text-xs text-[var(--color-text-muted)]">{t("history.shortened")}</p>
              )}
            </>
          ) : (
            <p className="text-xs text-[var(--color-text-muted)]">
              <span className={cn("block", gone && "line-through")}>
                {t("history.oneDay", { date: words.date(entry.date, true) })}
              </span>
              <span className="block">{words.day(entry.record)}</span>
            </p>
          )}
        </div>
        <Badge variant={badges[record.state]}>{t(`history.state.${record.state}`)}</Badge>
      </div>
      {(corrected || addedByCorrection) && (
        <div className="text-xs text-[var(--color-text-muted)]">
          {addedByCorrection && (
            <p>
              {t("history.added", { date: on(addedByCorrection.at) })}
              {why(addedByCorrection.reason)}
            </p>
          )}
          {corrected && (
            <p>
              {replaced()}
              {why(corrected.reason)}
            </p>
          )}
        </div>
      )}
      {children}
    </li>
  );
}
