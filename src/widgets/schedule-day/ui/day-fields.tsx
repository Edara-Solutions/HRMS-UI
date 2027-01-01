import { DAY_HOURS, PeriodFields, useShiftWords } from "@/features/company-shifts";

export interface DayValues {
  dayKind: "onsite" | "remote" | "off";
  periods: { start: string; end: string }[];
}

interface DayFieldsProps extends DayValues {
  /** Names the time boxes, e.g. the date. */
  what: string;
  /** Asks what kind of day it is. */
  legend: string;
  onChange: (values: DayValues) => void;
  /** Said for a day at the office, where the Shift's word does not fit. */
  onsite?: string;
}

const dayKinds = ["onsite", "remote", "off"] as const;

export function DayFields({ dayKind, periods, what, legend, onChange, onsite }: DayFieldsProps) {
  const words = useShiftWords();
  return (
    <>
      <fieldset className="flex flex-wrap gap-x-4 gap-y-1">
        <legend className="mb-1.5 font-semibold">{legend}</legend>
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
            {(kind === "onsite" && onsite) || words.kind(kind)}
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
