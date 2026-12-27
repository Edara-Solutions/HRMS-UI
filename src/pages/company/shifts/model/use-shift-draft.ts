import { useState } from "react";

import {
  type DayKind,
  type DraftDay,
  draftToDays,
  newShiftDraft,
  type Period,
  type ShiftDraft,
} from "./shift-week";

const untouched = JSON.stringify(newShiftDraft());

/** The new Shift being typed. */
export function useShiftDraft() {
  const [draft, setDraft] = useState(newShiftDraft);
  const change = (patch: Partial<ShiftDraft>) => setDraft((current) => ({ ...current, ...patch }));
  const changeDay = (index: number, patch: (day: DraftDay) => Partial<DraftDay>) =>
    setDraft((current) => ({
      ...current,
      days: current.days.map((day, at) => (at === index ? { ...day, ...patch(day) } : day)),
    }));

  return {
    reset: () => setDraft(newShiftDraft()),
    draft,
    days: draftToDays(draft),
    dirty: JSON.stringify(draft) !== untouched,
    setName: (name: string) => change({ name }),
    setUsual: (usual: Period[]) => change({ usual }),
    setWorksOnHolidays: (worksOnHolidays: boolean) => change({ worksOnHolidays }),
    setDayKind: (index: number, kind: DayKind) =>
      changeDay(index, () => (kind === "off" ? { off: true } : { off: false, place: kind })),
    toggleDay: (index: number) => changeDay(index, (day) => ({ off: !day.off })),
    /** `null` returns the day to the usual hours. */
    setDayPeriods: (index: number, own: Period[] | null) => changeDay(index, () => ({ own })),
  };
}
