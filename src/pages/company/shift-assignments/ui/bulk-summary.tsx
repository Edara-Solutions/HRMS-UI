import { useTranslation } from "react-i18next";

import { ClashingNames, useShiftWords } from "@/features/company-shifts";

import { byReason, type RefusedPerson } from "../model/bulk";
import type { Selection } from "../model/selection";

interface RefusedListProps {
  refused: readonly RefusedPerson[];
  /** Those chosen, for when someone hired later starts work. */
  people: Selection;
  /** What would happen reads differently from what did. */
  saved?: boolean;
}

export function RefusedList({ refused, people, saved = false }: RefusedListProps) {
  const { t } = useTranslation(["shift-assignments", "organization"]);
  const { date } = useShiftWords();
  if (refused.length === 0) return null;

  function named({ publicId, name, code }: RefusedPerson) {
    const shown = name ?? t("many.unknown");
    const hired = code === "BEFORE_HIRE_DATE" ? people.get(publicId)?.hireDate : undefined;
    return hired ? t("many.starting", { name: shown, date: date(hired) }) : shown;
  }

  return (
    <div className="space-y-1">
      <p className="font-semibold">
        {t(saved ? "result.refused" : "many.refused", { count: refused.length })}
      </p>
      <ul className="space-y-1">
        {byReason(refused).map(([reason, group]) => (
          <li key={reason} className="break-words">
            {t(`reason.${reason}`)}:{" "}
            {reason === "WORK_PERIODS_CLASH" ? (
              <ClashingNames people={group.map((person) => ({ ...person, name: named(person) }))} />
            ) : (
              <bdi>{group.map(named).join(t("organization:shifts.listSeparator"))}</bdi>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
