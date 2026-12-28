import { type ReactNode, useState } from "react";

import type { ShiftDay } from "../model/shift-week";
import type { useShiftDraft } from "../model/use-shift-draft";
import { DraftDays } from "./draft-days";
import { Problem } from "./problem";
import { RotationPreview } from "./rotation-preview";
import type { useDraftProblems } from "./use-draft-problems";
import { useShiftWords } from "./use-shift-words";

interface DraftWeekProps {
  form: ReturnType<typeof useShiftDraft>;
  checked: ReturnType<typeof useDraftProblems>;
  /** The hours being replaced, drawn faintly behind. */
  before?: ShiftDay[];
  /** Said under the days. */
  children?: ReactNode;
}

/** The days being typed, with their total, what is wrong and a Rotation's dates. */
export function DraftWeek({ form, checked, before, children }: DraftWeekProps) {
  const words = useShiftWords();
  const { draft, days } = form;
  const { found, daysProblem } = checked;
  const { hoursFit } = found;
  // Kept here, so that a look at the week does not lose it.
  const [previewFrom, setPreviewFrom] = useState<string>();
  return (
    <>
      <DraftDays
        // Nothing stays open from the other kind of Shift or from the form just saved.
        key={`${draft.repeats}-${form.resets}`}
        form={form}
        problems={checked.problems}
        wrong={{ usual: Boolean(found.usual), night: Boolean(found.night) }}
        adviseRest={hoursFit}
        before={before}
      />
      {hoursFit && (draft.repeats === "week" || !found.noWork) && (
        <p className="text-sm">{words.summary(days, draft.repeats)}</p>
      )}
      {daysProblem && <Problem className="text-sm">{daysProblem}</Problem>}
      {children}
      {draft.repeats === "rotation" && days.length > 0 && (
        <RotationPreview days={days} chosen={previewFrom} onChoose={setPreviewFrom} />
      )}
    </>
  );
}
