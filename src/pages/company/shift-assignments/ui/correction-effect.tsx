import { useTranslation } from "react-i18next";

import { useShiftWords } from "@/features/company-shifts";
import { type Told, WhoIsTold } from "@/widgets/schedule-day";

import type { SchedulePeriod } from "../model/assignment";
import { changedDays } from "../model/history";
import { usePeriodShift } from "./effect-summary";

/** Which days another Shift would be worked on, and who is told. */
export function PeriodsEffect({
  currentPeriods,
  periods,
  ...told
}: Told & { currentPeriods: SchedulePeriod[]; periods: SchedulePeriod[] }) {
  const { t } = useTranslation("shift-assignments");
  const { date } = useShiftWords();
  const periodShift = usePeriodShift();
  const changes = changedDays(currentPeriods, periods);
  const named = (period: SchedulePeriod | undefined) =>
    (period && periodShift(period)) ?? t("list.noSchedule");
  const dates = (from: string, to: string | null) =>
    to === null
      ? t("history.from", { date: date(from) })
      : to === from
        ? date(from)
        : t("history.span", { from: date(from), to: date(to) });

  return (
    <>
      {changes.length === 0 && <p>{t("correct.noChange")}</p>}
      <ul className="space-y-0.5">
        {changes.map(({ from, to, before, after }) => (
          <li key={from} className="font-semibold">
            {t("correct.change", {
              dates: dates(from, to),
              before: named(before),
              after: named(after),
            })}
          </li>
        ))}
      </ul>
      <WhoIsTold {...told} />
    </>
  );
}
