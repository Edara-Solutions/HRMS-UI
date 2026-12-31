import { ChevronLeft, ChevronRight } from "lucide-react";
import { useTranslation } from "react-i18next";

import { usePreferencesStore } from "@/shared/config";
import { entryName } from "@/shared/i18n";
import { cn } from "@/shared/lib/cn";
import { Button } from "@/shared/ui/button";
import { DatePicker } from "@/shared/ui/date-picker";

import {
  type ActiveBranches,
  type CopyEntry,
  coverageOf,
  type EntryState,
  goneBranches,
  startingOn,
  stepped,
} from "../model/copy";
import { weekdayDate } from "../model/format";
import { type HolidayBranchChoice, WhoFields } from "./who-fields";

/** What looking for the Islamic date found, kept while the entry holds it. */
export type IslamicDates = readonly string[];

interface CopyEntryRowProps {
  entry: CopyEntry;
  state: EntryState;
  today: string;
  /** Null when Branches may not be viewed. */
  branches: readonly HolidayBranchChoice[] | null;
  active: ActiveBranches;
  open: boolean;
  /** Translated; why the server refused this entry. */
  fault?: string;
  islamic?: IslamicDates;
  disabled: boolean;
  onOpen: () => void;
  onChange: (entry: CopyEntry) => void;
  onIslamic: () => void;
  onSameDate: () => void;
  onOtherDate: (date: string) => void;
}

export function CopyEntryRow({
  entry,
  state,
  today,
  branches,
  active,
  open,
  fault,
  islamic,
  disabled,
  onOpen,
  onChange,
  onIslamic,
  onSameDate,
  onOtherDate,
}: CopyEntryRowProps) {
  const { t, i18n } = useTranslation(["holidays", "common"]);
  const locale = usePreferencesStore((store) => store.locale);
  const name = entryName(entry.source, locale);
  const year = Number(entry.startsOn.slice(0, 4));
  const fixed = state === "have";
  const dates =
    entry.startsOn === entry.endsOn
      ? weekdayDate(entry.startsOn, locale)
      : `${weekdayDate(entry.startsOn, locale)} – ${weekdayDate(entry.endsOn, locale)}`;
  const coverage = coverageOf(entry, active);
  const chosen = entry.source.branches
    .concat(
      (branches ?? [])
        .filter(
          (branch) => !entry.source.branches.some((held) => held.publicId === branch.publicId),
        )
        .map((branch) => ({ ...branch, deleted: false })),
    )
    .filter((branch) => coverage.branches.includes(branch.publicId))
    .map((branch) => entryName(branch, locale))
    .join(", ");
  const gone = goneBranches(entry.source, active)
    .map((branch) => entryName(branch, locale))
    .join(", ");
  const [Earlier, Later] =
    i18n.dir() === "rtl" ? [ChevronRight, ChevronLeft] : [ChevronLeft, ChevronRight];

  const step = (days: -1 | 1, label: string, Icon: typeof ChevronLeft) => {
    const next = stepped(entry, days, today);
    return (
      <Button
        intent="toggle"
        iconOnly
        aria-label={`${label}: ${name}`}
        disabled={disabled || !next}
        onClick={() => next && onChange(next)}
      >
        <Icon aria-hidden="true" size={15} />
      </Button>
    );
  };

  const first = `${year}-01-01`;
  const earliest = today > first ? today : first;

  const dateField = (field: "startsOn" | "endsOn", label: string) => (
    <div className="space-y-1.5">
      <span className="block text-sm font-medium" aria-hidden="true">
        {label}
      </span>
      <DatePicker
        id={`copy-${field}-${entry.id}`}
        value={entry[field]}
        onChange={(value) => {
          if (!value) return;
          onChange({
            ...(field === "startsOn" ? startingOn(entry, value) : { ...entry, endsOn: value }),
            islamic: false,
          });
        }}
        today={today}
        min={field === "endsOn" && entry.startsOn > earliest ? entry.startsOn : earliest}
        max={field === "startsOn" ? `${year}-12-31` : undefined}
        locale={locale}
        numberingSystem="latn"
        weekStartsOn={0}
        messageSpace={false}
        text={{
          description: label,
          placeholder: t("chooseDate"),
          previousMonth: t("common:datePicker.previousMonth"),
          nextMonth: t("common:datePicker.nextMonth"),
          clear: t("common:datePicker.clear"),
          cancel: t("common:datePicker.cancel"),
          apply: t("common:datePicker.apply"),
        }}
      />
    </div>
  );

  return (
    <li
      id={`copy-entry-${entry.id}`}
      aria-labelledby={`copy-name-${entry.id}`}
      className="grid scroll-mt-4 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 py-2.5"
    >
      <input
        type="checkbox"
        aria-labelledby={`copy-name-${entry.id}`}
        className="size-4 accent-[var(--color-primary-fill)]"
        checked={entry.ticked && state === "open"}
        disabled={disabled || state !== "open"}
        onChange={(event) => onChange({ ...entry, ticked: event.target.checked })}
      />
      <div className="min-w-0">
        <button
          type="button"
          id={`copy-name-${entry.id}`}
          aria-expanded={fixed ? undefined : open}
          disabled={fixed}
          onClick={onOpen}
          className={cn(
            "block max-w-full cursor-pointer break-words text-start text-[13.5px] font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--color-primary)] disabled:cursor-default",
            (state !== "open" || !entry.ticked) && "text-[var(--color-text-muted)]",
          )}
        >
          <bdi className="font-semibold">{name}</bdi>
        </button>
        <p className="text-xs text-[var(--color-text-muted)]">
          {state === "have" ? t("copy.have") : <span>{dates}</span>}
          {state !== "have" && chosen && ` · ${chosen}`}
        </p>
        {state === "past" && (
          <p className="text-xs text-[var(--color-text-muted)]">{t("copy.past")}</p>
        )}
        {state !== "have" && gone && (
          <p className="text-xs text-[var(--color-text-muted)]">
            {t("copy.gone", { names: gone })}
          </p>
        )}
        {state === "nobody" && (
          <p className="text-xs text-[var(--color-text-muted)]">{t("copy.nobody")}</p>
        )}
        {entry.islamic && (
          <p className="text-xs text-[var(--color-text-muted)]">{t("copy.estimate")}</p>
        )}
        {fault && (
          <p role="alert" className="text-xs text-[var(--color-danger)]">
            {fault}
          </p>
        )}
      </div>
      {fixed ? (
        <span />
      ) : (
        <div className="flex">
          {step(-1, t("earlier"), Earlier)}
          {step(1, t("later"), Later)}
        </div>
      )}
      {open && !fixed && (
        <fieldset disabled={disabled} className="col-start-2 col-end-4 min-w-0 space-y-3 pt-3">
          {dateField("startsOn", t("field.first"))}
          {dateField("endsOn", t("field.last"))}
          {!entry.source.wholeCompany && (
            <WhoFields
              id={`copy-branches-${entry.id}`}
              wholeCompany={coverage.wholeCompany}
              selected={coverage.branches}
              choices={branches}
              onChange={(change) => onChange({ ...entry, coverage: { ...coverage, ...change } })}
            />
          )}
          {islamic?.length === 0 && (
            <p role="status" className="text-xs">
              {t("copy.noIslamic", { year })}
            </p>
          )}
          {entry.islamic && islamic && islamic.length > 1 && (
            <p className="text-xs">
              {t("copy.twice", { year })}{" "}
              {islamic
                .filter((date) => date !== entry.startsOn)
                .map((date) => (
                  <Button key={date} variant="link" size="xs" onClick={() => onOtherDate(date)}>
                    {t("copy.other", { date: weekdayDate(date, locale) })}
                  </Button>
                ))}
            </p>
          )}
          <Button variant="link" size="xs" onClick={entry.islamic ? onSameDate : onIslamic}>
            {t(entry.islamic ? "copy.same" : "copy.islamic")}
          </Button>
        </fieldset>
      )}
    </li>
  );
}
