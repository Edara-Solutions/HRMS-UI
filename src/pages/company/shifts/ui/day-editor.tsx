import { useRef } from "react";
import { flushSync } from "react-dom";
import { useTranslation } from "react-i18next";

import { Button } from "@/shared/ui/button";

import type { DayKind, Period } from "../model/shift-week";
import { About } from "./about";
import { PeriodFields } from "./period-fields";
import { useShiftWords } from "./use-shift-words";

const kinds = ["onsite", "remote", "off"] as const;

interface DayEditorProps {
  day: number;
  kind: DayKind;
  periods: Period[];
  /** The day has hours of its own rather than the usual ones. */
  own: boolean;
  /** The element saying what is wrong with this day, while something is. */
  problemId?: string;
  onKind: (kind: DayKind) => void;
  /** `null` returns the day to the usual hours. */
  onPeriods: (periods: Period[] | null) => void;
}

/** One day's place and hours, changed in its own row. */
export function DayEditor({
  day,
  kind,
  periods,
  own,
  problemId,
  onKind,
  onPeriods,
}: DayEditorProps) {
  const { t } = useTranslation("organization");
  const words = useShiftWords();
  const firstChoice = useRef<HTMLButtonElement>(null);

  // The button leaves the page with the press, so focus is handed on.
  function takeUsual() {
    flushSync(() => onPeriods(null));
    firstChoice.current?.focus();
  }
  return (
    <div className="mt-3 space-y-3 border-t border-[var(--color-border)] pt-3">
      <div className="flex flex-wrap items-center gap-2">
        <div role="group" aria-label={t("shifts.place")} className="flex gap-1">
          {kinds.map((choice) => (
            <Button
              key={choice}
              ref={choice === "onsite" ? firstChoice : undefined}
              intent="utility"
              pressed={kind === choice}
              onClick={() => onKind(choice)}
            >
              {words.kind(choice)}
            </Button>
          ))}
        </div>
        <About topic="remote" name={words.kind("remote")} />
      </div>
      {kind !== "off" && (
        <>
          <PeriodFields
            periods={periods}
            what={words.dayName(day)}
            problemId={problemId}
            onChange={onPeriods}
          />
          {own && (
            <Button variant="link" size="xs" onClick={takeUsual}>
              {t("shifts.useUsual")}
            </Button>
          )}
        </>
      )}
    </div>
  );
}
