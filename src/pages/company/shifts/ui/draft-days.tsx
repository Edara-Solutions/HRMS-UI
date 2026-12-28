import { useRef, useState } from "react";
import { flushSync } from "react-dom";
import { useTranslation } from "react-i18next";

import { Button } from "@/shared/ui/button";

import {
  changedByHand,
  hasOwnHours,
  LONG_CYCLE_DAYS,
  periodsFor,
  type ShiftDay,
} from "../model/shift-week";
import type { useShiftDraft } from "../model/use-shift-draft";
import { DayEditor } from "./day-editor";
import { RestNotice } from "./rest-notice";
import { dayProblemId, ShiftDays } from "./shift-days";
import { useShiftWords } from "./use-shift-words";

interface DraftDaysProps {
  form: ReturnType<typeof useShiftDraft>;
  problems: Partial<Record<number, string>>;
  /** Hours that are wrong, so no length can be told for the days that follow them. */
  wrong: { usual: boolean; night: boolean };
  /** The hours are whole and free of problems, so rest between the days can be judged. */
  adviseRest: boolean;
  /** The hours being replaced, drawn faintly behind. */
  before?: ShiftDay[];
}

/** The days of the Shift being typed, each changed in its own row. */
export function DraftDays({ form, problems, wrong, adviseRest, before }: DraftDaysProps) {
  const { t } = useTranslation("organization");
  const words = useShiftWords();
  const [editing, setEditing] = useState<number | null>(null);
  const { draft, rows, days } = form;
  const { repeats } = draft;
  const changed = changedByHand(draft);
  const area = useRef<HTMLDivElement>(null);
  // A day the cycle no longer has must not be open when the cycle grows back.
  if (editing !== null && editing >= rows.length) setEditing(null);

  function toggle(day: number) {
    flushSync(() => setEditing(editing === day ? null : day));
    // In a long cycle the row scrolls inside its own area, which would hide what just opened.
    if (rows.length > LONG_CYCLE_DAYS)
      area.current?.querySelector("[data-day-editor]")?.scrollIntoView?.({ block: "nearest" });
  }

  // The button leaves the page with the press, so focus is handed to the first day.
  function reset() {
    flushSync(() => form.resetDays());
    area.current?.querySelector<HTMLButtonElement>("button[aria-expanded]")?.focus();
  }

  const list = (
    <ShiftDays
      days={days}
      repeats={repeats}
      label={t(repeats === "week" ? "shifts.week" : "shifts.cycle")}
      problems={problems}
      adviseRest={adviseRest}
      // Days of another length of cycle do not answer to each other.
      before={before?.length === days.length ? before : undefined}
      lengthUnknown={(day) => {
        const row = rows[day];
        return !!row && !row.off && !Array.isArray(row.hours) && wrong[row.hours];
      }}
      action={(day) => (
        <Button
          intent="action"
          size="sm"
          aria-expanded={editing === day}
          aria-label={t(editing === day ? "shifts.doneDay" : "shifts.editDay", {
            day: words.dayName(day, repeats),
          })}
          onClick={() => toggle(day)}
        >
          {t(editing === day ? "shifts.done" : "shifts.edit")}
        </Button>
      )}
      editor={(day) => {
        const current = rows[day];
        return (
          editing === day &&
          current && (
            <DayEditor
              name={words.dayName(day, repeats)}
              kind={current.off ? "off" : current.place}
              periods={periodsFor(draft, current.hours)}
              own={hasOwnHours(draft, day, current.hours)}
              problemId={problems[day] ? dayProblemId(day) : undefined}
              onKind={(kind) => form.setDayKind(day, kind)}
              onPeriods={(periods) => form.setDayPeriods(day, periods)}
            />
          )
        );
      }}
    />
  );

  return (
    <div ref={area} className="space-y-2">
      {list}
      {changed > 0 && (
        <p className="flex flex-wrap items-center gap-2 text-sm">
          {t("shifts.rotation.changed", { count: changed })}
          <Button variant="link" size="xs" onClick={reset}>
            {t("shifts.rotation.reset")}
          </Button>
        </p>
      )}
      {adviseRest && <RestNotice days={days} repeats={repeats} />}
    </div>
  );
}
