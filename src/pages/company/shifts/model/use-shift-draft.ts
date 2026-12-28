import { useState } from "react";

import {
  applyPreset,
  type DayKind,
  draftDays,
  draftToDays,
  editDay,
  hasOwnHours,
  newCycle,
  newShiftDraft,
  type Pattern,
  type Period,
  type Repeats,
  type RotationPreset,
  type ShiftDraft,
} from "./shift-week";

/** The days being typed: of a new Shift, or new hours of a saved one. */
export function useShiftDraft(initial: () => ShiftDraft = newShiftDraft) {
  // What the form was filled with, to tell whether anything has been typed since.
  const [filled, setFilled] = useState(initial);
  const [draft, setDraft] = useState(filled);
  const [resets, setResets] = useState(0);
  const change = (patch: Partial<ShiftDraft>) => setDraft((current) => ({ ...current, ...patch }));
  const changeDay = (index: number, patch: Parameters<typeof editDay>[2]) =>
    setDraft((current) => editDay(current, index, patch));

  function load(next: ShiftDraft) {
    setFilled(next);
    setDraft(next);
    setResets((count) => count + 1);
  }

  return {
    load,
    reset: () => load(newShiftDraft()),
    /** Counts the fresh forms, so that what was open in the last one can be closed. */
    resets,
    draft,
    rows: draftDays(draft),
    days: draftToDays(draft),
    dirty: JSON.stringify(draft) !== JSON.stringify(filled),
    setName: (name: string) => change({ name }),
    setUsual: (usual: Period[]) => change({ usual }),
    setWorksOnHolidays: (worksOnHolidays: boolean) => change({ worksOnHolidays }),
    setRepeats: (repeats: Repeats) => change({ repeats }),
    setNight: (night: Period[]) => change({ night }),
    setPattern: (pattern: Pattern) => change({ pattern }),
    setPreset: (preset: RotationPreset) => setDraft((current) => applyPreset(current, preset)),
    /** Every day of a Rotation follows the pattern and the usual hours again. */
    resetDays: () => change({ cycle: newCycle() }),
    setDayKind: (index: number, kind: DayKind) =>
      changeDay(index, kind === "off" ? { off: true } : { off: false, place: kind }),
    toggleDay: (index: number) =>
      setDraft((current) => editDay(current, index, { off: !current.week[index]?.off })),
    /** `null` returns the day to the hours it follows. */
    setDayPeriods: (index: number, own: Period[] | null) =>
      setDraft((current) => {
        const hours = own ?? (hasOwnHours(current, index, "night") ? "usual" : "night");
        return editDay(current, index, { hours });
      }),
  };
}
