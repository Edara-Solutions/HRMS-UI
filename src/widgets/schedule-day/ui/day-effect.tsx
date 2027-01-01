import { useTranslation } from "react-i18next";

import { useShiftWords } from "@/features/company-shifts";
import type { companyScheduleOperations, OperationResult } from "@/shared/api";

export type DayAnswer = OperationResult<
  typeof companyScheduleOperations.previewDayChange
>["before"];

export interface Told {
  name: string;
  notified: { employee: boolean; manager: boolean };
}

export function WhoIsTold({ name, notified: { employee, manager } }: Told) {
  const { t } = useTranslation("shift-assignments");
  const told = employee ? (manager ? "both" : "employee") : manager ? "manager" : "none";
  return <p className="text-[var(--color-text-muted)]">{t(`told.${told}`, { name })}</p>;
}

/** What one day was and would be, and who is told. */
export function DayEffect({
  date,
  before,
  after,
  onsite,
  ...told
}: Told & { date: string; before: DayAnswer; after: DayAnswer; onsite?: string }) {
  const { t } = useTranslation("shift-assignments");
  const words = useShiftWords();
  const said = ({ day }: DayAnswer) => {
    if (!day) return t("list.noSchedule");
    if (day.kind === "off") return words.kind("off");
    return `${(day.kind === "onsite" && onsite) || words.kind(day.kind)} ${words.hours(day)}`;
  };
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
