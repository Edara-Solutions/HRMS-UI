import { useTranslation } from "react-i18next";

import type { DayProblem, draftProblems } from "@/features/company-shifts";
import { useShiftWords } from "@/features/company-shifts";

import type { useShiftDraft } from "../model/use-shift-draft";

interface Refused {
  days: number[];
  /** The days as a whole. */
  week: boolean;
}

/** What is wrong with the days being typed, in the reader's words, and with what the server refused. */
export function useDraftProblems(
  { draft, days }: ReturnType<typeof useShiftDraft>,
  found: ReturnType<typeof draftProblems>,
  refused: Refused | null,
) {
  const { t } = useTranslation("organization");
  const words = useShiftWords();
  /** The end of a night and the start of the day it runs into. */
  function boundary(day: number) {
    const [ending, starting] = [days[day], days[(day + 1) % days.length]];
    const end = ending && ending.kind !== "off" ? ending.periods.at(-1)?.end : undefined;
    const start = starting && starting.kind !== "off" ? starting.periods[0]?.start : undefined;
    return { end: words.time(end ?? ""), start: words.time(start ?? "") };
  }
  // A night is told with both days and the earliest start that works.
  function message({ day, code }: DayProblem) {
    if (code !== "night") return t(`shifts.problem.${code}`);
    return t("shifts.problem.night", {
      day: words.dayName(day, draft.repeats),
      next: words.dayName((day + 1) % days.length, draft.repeats),
      ...boundary(day),
    });
  }
  const problems: Partial<Record<number, string>> = {};
  for (const day of refused?.days ?? []) {
    problems[day] = t("shifts.problem.refused");
  }
  for (const problem of found.days) {
    problems[problem.day] = message(problem);
  }

  const hoursProblem = (problem: DayProblem | null) => {
    if (!problem) {
      return null;
    }
    if (problem.code !== "night") return t(`shifts.problem.${problem.code}`);
    return t("shifts.problem.usualNight", boundary(problem.day));
  };

  return {
    found,
    problems,
    usualProblem: hoursProblem(found.usual),
    nightProblem: hoursProblem(found.night),
    daysProblem: found.noWork
      ? t("shifts.problem.noWork")
      : refused?.week
        ? t("shifts.problem.refused")
        : null,
  };
}
