import { useState } from "react";
import { useTranslation } from "react-i18next";

import type { Repeats } from "@/features/company-shifts";
import { useShiftWords } from "@/features/company-shifts";
import { cn } from "@/shared/lib/cn";
import { Button } from "@/shared/ui/button";

import {
  type HoursList,
  type HoursSet,
  listedPeriods,
  pastSets,
  periodsFrom,
  periodShares,
} from "../model/hours-over-time";

/** A period, or past hours, chosen to be looked at. */
interface Choice {
  key: string;
  hours: HoursSet;
  /** Where it stands, in words: the set's state, or that lasting hours come back. */
  state: HoursSet["state"] | "BACK" | "FOLLOWS";
  /** Its dates in words. */
  dates: string;
}

interface HoursOverTimeProps {
  choices: ReturnType<typeof useHoursChoices>;
  repeats: Repeats;
  /** The key of the choice shown below. */
  shown: string | undefined;
  onShow: (choice: Choice) => void;
}

/** Which hours apply when, from today, drawn to scale where there is room; past ones on request. */
export function useHoursChoices(list: HoursList | undefined, today: string) {
  const { t } = useTranslation("organization");
  const words = useShiftWords();
  if (!list) {
    return { current: [], past: [], shares: [] };
  }

  const all = listedPeriods(list);
  /** Hours that apply only later are not "active" then, whatever their set is today. */
  function stateOf({ startsOn, hours }: (typeof all)[number]): Choice["state"] {
    if (startsOn <= today || hours.state !== "ACTIVE") {
      return hours.state;
    }
    const before = all.some(
      (span) => span.startsOn < startsOn && span.hours.publicId === hours.publicId,
    );
    return before ? "BACK" : "FOLLOWS";
  }

  const spans = periodsFrom(list, today);
  return {
    current: spans.map((span): Choice => ({
      key: span.startsOn,
      hours: span.hours,
      state: stateOf(span),
      dates: words.dates(span.startsOn, span.endsOn, today),
    })),
    past: pastSets(list).map((set): Choice => ({
      key: set.publicId,
      hours: set,
      state: set.state,
      dates:
        set.endsOn === null
          ? t("shifts.hours.from", { from: words.date(set.startsOn) })
          : t("shifts.hours.span", {
              from: words.date(set.startsOn),
              to: words.date(set.endsOn),
            }),
    })),
    shares: periodShares(spans, today),
  };
}

export function HoursOverTime({ choices, repeats, shown, onShow }: HoursOverTimeProps) {
  const { t } = useTranslation("organization");
  const words = useShiftWords();
  const [showPast, setShowPast] = useState(false);
  const { current, past, shares } = choices;

  const block = (choice: Choice) => (
    <button
      type="button"
      aria-pressed={shown === choice.key}
      className={cn(
        "flex h-full w-full cursor-pointer flex-col items-start gap-1 rounded-[var(--radius-md)] border p-3 text-start text-[13px] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-primary)]",
        shown === choice.key
          ? "border-[var(--color-primary)] bg-[var(--color-primary-soft)]"
          : "border-[var(--color-border)]",
      )}
      onClick={() => onShow(choice)}
    >
      <span className="font-semibold">{choice.dates}</span>
      <span>{words.pattern(choice.hours.days, repeats)}</span>
      <span className="text-xs text-[var(--color-text-muted)]">
        {t(`shifts.hours.state.${choice.state}`)}
      </span>
      {shown === choice.key && (
        <span className="text-xs font-semibold text-[var(--color-primary)]">
          {t("shifts.hours.shown")}
        </span>
      )}
    </button>
  );

  return (
    <div className="@container space-y-3">
      <ol aria-label={t("shifts.hours.title")} className="flex flex-col gap-1.5 @2xl:flex-row">
        {current.map((choice, index) => (
          <li
            key={choice.key}
            // Never so narrow that its words cannot be read.
            className="min-w-0 @2xl:min-w-36 @2xl:basis-0"
            style={{ flexGrow: shares[index] }}
          >
            {block(choice)}
          </li>
        ))}
      </ol>
      {past.length > 0 && (
        <>
          <Button variant="link" size="xs" onClick={() => setShowPast(!showPast)}>
            {t(showPast ? "shifts.hours.hidePast" : "shifts.hours.showPast")}
          </Button>
          {showPast && (
            <ul aria-label={t("shifts.hours.past")} className="grid gap-1.5 @2xl:grid-cols-3">
              {past.map((choice) => (
                <li key={choice.key}>{block(choice)}</li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  );
}
