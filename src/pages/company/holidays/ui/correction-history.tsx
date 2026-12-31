import { type ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";

import { usePreferencesStore } from "@/shared/config";
import { entryName } from "@/shared/i18n";
import { todayCalendarDate } from "@/shared/lib/format-date";
import { Button } from "@/shared/ui/button";

import type { Holiday } from "../api/holidays";
import { fullDate, shortDate } from "../model/format";

/** What the server notes of one correction. It leaves the reason out for most readers. */
function Note({
  text,
  correction,
}: {
  text: "history.made" | "history.removed";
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

/** How a corrected holiday came to be what it is. */
export function VersionHistory({
  holiday,
  versions,
}: {
  holiday: Holiday;
  versions: readonly Holiday[];
}) {
  const { t } = useTranslation("holidays");
  return (
    <Disclosure label={t("history.open")}>
      {holiday.addedByCorrection && (
        <Note text="history.made" correction={holiday.addedByCorrection} />
      )}
      <ul className="divide-y divide-[var(--color-border)]">
        {versions.map((version) => (
          <Record key={version.publicId} record={version}>
            {version.addedByCorrection && (
              <Note text="history.made" correction={version.addedByCorrection} />
            )}
          </Record>
        ))}
      </ul>
    </Disclosure>
  );
}

export function RemovedHolidays({ records }: { records: readonly Holiday[] }) {
  const { t } = useTranslation("holidays");
  return (
    <Disclosure label={t("history.removedList", { total: records.length })}>
      <ul className="divide-y divide-[var(--color-border)]">
        {records.map((record) => (
          <Record key={record.publicId} record={record}>
            {record.corrected && <Note text="history.removed" correction={record.corrected} />}
          </Record>
        ))}
      </ul>
    </Disclosure>
  );
}
