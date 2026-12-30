import { useTranslation } from "react-i18next";

import { useShiftWords } from "@/features/company-shifts";

import type { SchedulePeriod } from "../model/assignment";
import { changedDays, type DayChangeAnswer } from "../model/history";
import { usePeriodShift } from "./effect-summary";
import { useRecordWords } from "./history-entry";

interface Told {
  name: string;
  notified: { employee: boolean; manager: boolean };
}

function WhoIsTold({ name, notified: { employee, manager } }: Told) {
  const { t } = useTranslation("shift-assignments");
  const told = employee ? (manager ? "both" : "employee") : manager ? "manager" : "none";
  return <p className="text-[var(--color-text-muted)]">{t(`told.${told}`, { name })}</p>;
}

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

/** What one day was and would be, and who is told. */
export function DayEffect({
  date,
  before,
  after,
  ...told
}: Told & { date: string; before: DayChangeAnswer; after: DayChangeAnswer }) {
  const { t } = useTranslation("shift-assignments");
  const words = useRecordWords();
  const said = ({ day }: DayChangeAnswer) => (day ? words.day({ day }) : t("list.noSchedule"));
  return (
    <>
      <p className="font-semibold">
        {t("correct.change", {
          dates: words.date(date, true),
          before: said(before),
          after: said(after),
        })}
      </p>
      <WhoIsTold {...told} />
    </>
  );
}
