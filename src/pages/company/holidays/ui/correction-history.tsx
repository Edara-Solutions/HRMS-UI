import { useQueries } from "@tanstack/react-query";
import { type ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";

import { usePreferencesStore } from "@/shared/config";
import { entryName } from "@/shared/i18n";
import { todayCalendarDate } from "@/shared/lib/format-date";
import { Button } from "@/shared/ui/button";

import { type Holiday, holidaysQuery } from "../api/holidays";
import { fullDate, shortDate } from "../model/format";
import { versionsBefore } from "../model/history";

/** What the server notes of one correction. It leaves the reason out for most readers. */
function Note({
  text,
  correction,
}: {
  text: "history.made" | "history.removed" | "history.replacedElsewhere";
  correction: { at: string; reason?: string | null };
}) {
  const { t } = useTranslation("holidays");
  const locale = usePreferencesStore((state) => state.locale);
  const date = fullDate(todayCalendarDate(undefined, new Date(correction.at)), locale);
  return (
    <p className="break-words text-xs text-[var(--color-text-muted)]">
      {t(text, { date })}
      {correction.reason && (
        <span className="block">
          {t("history.reason")} <bdi>{correction.reason}</bdi>
        </span>
      )}
    </p>
  );
}

function Record({ record, children }: { record: Holiday; children?: ReactNode }) {
  const { t } = useTranslation("holidays");
  const locale = usePreferencesStore((state) => state.locale);
  return (
    <li className="space-y-0.5 py-2">
      <p className="break-words text-[13px] line-through">
        <bdi>{entryName(record, locale)}</bdi>
      </p>
      <p className="text-xs text-[var(--color-text-muted)]">
        {record.startsOn === record.endsOn
          ? shortDate(record.startsOn, locale)
          : `${shortDate(record.startsOn, locale)} – ${shortDate(record.endsOn, locale)}`}
        {" · "}
        {record.wholeCompany
          ? t("who.all")
          : record.branches.map((branch) => entryName(branch, locale)).join(", ")}
      </p>
      {children}
    </li>
  );
}

/** A list that stays closed until asked for. */
function Disclosure({ label, children }: { label: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <div>
      <Button variant="link" size="xs" aria-expanded={open} onClick={() => setOpen(!open)}>
        {label}
      </Button>
      {open && children}
    </div>
  );
}

function Versions({
  versions,
  year,
}: {
  versions: readonly Holiday[];
  /** The year shown; a version wholly outside it says which it is in. */
  year: number;
}) {
  const { t } = useTranslation("holidays");
  const shown = String(year);
  return (
    <ul className="divide-y divide-[var(--color-border)]">
      {versions.map((version) => (
        <Record key={version.publicId} record={version}>
          {!version.startsOn.startsWith(shown) && !version.endsOn.startsWith(shown) && (
            <p className="text-xs text-[var(--color-text-muted)]">
              {t("history.inYear", { year: version.startsOn.slice(0, 4) })}
            </p>
          )}
          {version.addedByCorrection && (
            <Note text="history.made" correction={version.addedByCorrection} />
          )}
        </Record>
      ))}
    </ul>
  );
}

interface HistoryProps {
  identity: string;
  year: number;
  holiday: Holiday;
  /** The year's replaced and removed records. */
  earlier: readonly Holiday[];
}

/** A correction may move a holiday over a new year, so the years on both sides are read too. */
function AcrossYears({ identity, year, holiday, earlier }: HistoryProps) {
  const { t } = useTranslation("holidays");
  const others = [year - 1, year + 1];
  const beside = useQueries({ queries: others.map((other) => holidaysQuery(identity, other)) });
  const unread = others.filter((_, index) => beside[index]?.isError);
  const records = new Map(
    [...beside.flatMap((read) => read.data?.earlier ?? []), ...earlier].map((record) => [
      record.publicId,
      record,
    ]),
  );
  return (
    <>
      <Versions versions={versionsBefore(holiday.publicId, [...records.values()])} year={year} />
      {unread.length > 0 && (
        <p role="status" className="text-xs text-[var(--color-text-muted)]">
          {t("history.unread", { years: unread.join(", ") })}
        </p>
      )}
    </>
  );
}

/** How a corrected holiday came to be what it is. */
export function VersionHistory(props: HistoryProps) {
  const { t } = useTranslation("holidays");
  const { addedByCorrection } = props.holiday;
  return (
    <Disclosure label={t("history.open")}>
      {addedByCorrection && <Note text="history.made" correction={addedByCorrection} />}
      <AcrossYears {...props} />
    </Disclosure>
  );
}

export function RemovedHolidays({
  identity,
  year,
  records,
  earlier,
}: {
  identity: string;
  year: number;
  records: readonly Holiday[];
  earlier: readonly Holiday[];
}) {
  const { t } = useTranslation("holidays");
  return (
    <Disclosure label={t("history.removedList", { total: records.length })}>
      <ul className="divide-y divide-[var(--color-border)]">
        {records.map((record) => (
          <Record key={record.publicId} record={record}>
            {record.corrected && (
              <Note
                text={
                  record.corrected.replacedByPublicId
                    ? "history.replacedElsewhere"
                    : "history.removed"
                }
                correction={record.corrected}
              />
            )}
            <AcrossYears identity={identity} year={year} holiday={record} earlier={earlier} />
          </Record>
        ))}
      </ul>
    </Disclosure>
  );
}
