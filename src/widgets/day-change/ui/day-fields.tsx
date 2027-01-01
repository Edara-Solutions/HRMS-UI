import { useTranslation } from "react-i18next";

import { DAY_HOURS, PeriodFields, useShiftWords } from "@/features/company-shifts";

export interface DayValues {
  dayKind: "onsite" | "remote" | "off";
  periods: { start: string; end: string }[];
}

interface DayFieldsProps extends DayValues {
  /** Names the time boxes, e.g. the date. */
  what: string;
  onChange: (values: DayValues) => void;
}

const dayKinds = ["onsite", "remote", "off"] as const;

export function DayFields({ dayKind, periods, what, onChange }: DayFieldsProps) {
  const { t } = useTranslation("shift-assignments");
  const words = useShiftWords();
  return (
    <>
      <fieldset className="flex flex-wrap gap-x-4 gap-y-1">
        <legend className="mb-1.5 font-semibold">{t("correct.dayKind")}</legend>
        {dayKinds.map((kind) => (
          <label key={kind} className="flex cursor-pointer items-center gap-1.5">
            <input
              type="radio"
              name="day-kind"
              className="accent-[var(--color-primary)]"
              checked={dayKind === kind}
              onChange={() =>
                onChange({
                  dayKind: kind,
                  periods: periods.length ? periods : [{ ...DAY_HOURS }],
                })
              }
            />
            {words.kind(kind)}
          </label>
        ))}
      </fieldset>
      {dayKind !== "off" && (
        <PeriodFields
          periods={periods}
          what={what}
          onChange={(next) => onChange({ dayKind, periods: next })}
        />
      )}
    </>
  );
}
