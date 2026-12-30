import { useTranslation } from "react-i18next";

import { useShiftWords } from "@/features/company-shifts";
import { Badge } from "@/shared/ui/badge";

import { dayChangeToday, isHiredLater, type ScheduledPerson } from "../model/assignment";
import { usePeriodShift } from "./effect-summary";

/** What someone works on their own today, or when they start. */
export function CurrentWork({ person }: { person: ScheduledPerson }) {
  const { t } = useTranslation("shift-assignments");
  const words = useShiftWords();
  const periodShift = usePeriodShift();

  if (isHiredLater(person)) {
    const shift = person.next && periodShift(person.next);
    return (
      <span className="block">
        <span className="block">{t("list.startsWork", { date: words.date(person.hireDate) })}</span>
        {shift && <bdi className="block text-[var(--color-text)]">{shift}</bdi>}
      </span>
    );
  }

  const shift = person.current && periodShift(person.current);
  const change = dayChangeToday(person);
  return (
    <>
      {shift ? (
        <bdi className="text-[var(--color-text)]">{shift}</bdi>
      ) : (
        <span className="font-semibold text-[var(--color-text)]">{t("list.noSchedule")}</span>
      )}
      {change && (
        <span className="mt-1 block text-xs">
          <Badge variant="info">{t("list.dayChanged")}</Badge>
          {": "}
          {change.day.kind === "off"
            ? words.kind("off")
            : `${words.kind(change.day.kind)} ${words.hours(change.day)}`}
        </span>
      )}
    </>
  );
}
