import { Plus, X } from "lucide-react";
import { type ReactNode, useRef } from "react";
import { flushSync } from "react-dom";
import { useTranslation } from "react-i18next";

import { usePreferencesStore } from "@/shared/config";
import { Button } from "@/shared/ui/button";
import { TimePicker } from "@/shared/ui/time-picker";

import {
  dayMinutes,
  endsAtMidnight,
  endsNextDay,
  type Period,
  SECOND_PERIOD,
} from "../model/shift-week";
import { useShiftWords } from "./use-shift-words";

interface PeriodFieldsProps {
  periods: Period[];
  /** Names the boxes, e.g. "Monday". */
  what: string;
  onChange: (periods: Period[]) => void;
  /** The element saying what is wrong with these hours, while something is. */
  problemId?: string;
  /** Placed after "Second period", to explain it. */
  about?: ReactNode;
}

/** One or two work periods, each a start and an end. */
export function PeriodFields({ periods, what, onChange, problemId, about }: PeriodFieldsProps) {
  const { t } = useTranslation("organization");
  const clock = usePreferencesStore((state) => state.clock);
  const secondRow = useRef<HTMLDivElement>(null);
  const addButton = useRef<HTMLButtonElement>(null);
  const words = useShiftWords();
  const last = periods.at(-1);
  const whole = periods.every(({ start, end }) => start && end && start !== end);
  const crossing =
    whole && last
      ? endsNextDay(last)
        ? "shifts.crosses.nextDay"
        : endsAtMidnight(last)
          ? "shifts.crosses.midnight"
          : null
      : null;
  const text = {
    list: t("shifts.time.list"),
    invalid: t("shifts.time.invalid"),
    am: t("shifts.clock.am"),
    pm: t("shifts.clock.pm"),
  };

  function box(period: Period, slot: number, field: keyof Period) {
    const name = `${slot === 0 ? "period" : "second"}${field === "start" ? "Start" : "End"}`;
    return (
      <TimePicker
        aria-label={t(`shifts.${name}`, { what })}
        value={period[field] || undefined}
        clock={clock}
        text={text}
        invalid={Boolean(problemId)}
        aria-describedby={problemId}
        describeOption={
          field === "end"
            ? (end) =>
                endsNextDay({ start: period.start, end }) ? t("shifts.time.nextDay") : undefined
            : undefined
        }
        onChange={(value) =>
          onChange(
            periods.map((current, index) =>
              index === slot ? { ...current, [field]: value ?? "" } : current,
            ),
          )
        }
      />
    );
  }

  // Each button leaves the page with the press, so focus is handed on.
  function addSecond() {
    flushSync(() => onChange([...periods, { ...SECOND_PERIOD }]));
    secondRow.current?.querySelector("input")?.focus();
  }

  function removeSecond() {
    flushSync(() => onChange(periods.slice(0, 1)));
    addButton.current?.focus();
  }

  return (
    <div className="space-y-2">
      {periods.map((period, slot) => (
        // A period is told apart only by being the first or the second.
        <div
          key={slot === 0 ? "first" : "second"}
          ref={slot === 1 ? secondRow : undefined}
          className="flex items-start gap-2"
        >
          {box(period, slot, "start")}
          <span className="pt-2 text-sm text-[var(--color-text-muted)]">{t("shifts.to")}</span>
          {box(period, slot, "end")}
          {slot === 1 && (
            <Button
              intent="toggle"
              iconOnly
              aria-label={t("shifts.removeSecondPeriod")}
              onClick={removeSecond}
            >
              <X aria-hidden="true" size={15} />
            </Button>
          )}
        </div>
      ))}
      {crossing && (
        <p className="text-xs text-[var(--color-text-muted)]">
          {t(crossing, { length: words.shortDuration(dayMinutes({ kind: "onsite", periods })) })}
        </p>
      )}
      {periods.length === 1 && (
        <div className="flex items-center gap-2">
          <Button
            ref={addButton}
            variant="link"
            size="xs"
            leadingIcon={<Plus aria-hidden="true" size={13} />}
            onClick={addSecond}
          >
            {t("shifts.addSecondPeriod")}
          </Button>
          {about}
        </div>
      )}
    </div>
  );
}
