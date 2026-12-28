import { useTranslation } from "react-i18next";

import { EntryNameFields, type NameRefusal } from "@/features/company-entry-names";
import { Button } from "@/shared/ui/button";

import { WEEK_DAYS, worksNights } from "../model/shift-week";
import type { useShiftDraft } from "../model/use-shift-draft";
import { About } from "./about";
import { HoursFields } from "./hours-fields";
import { RepeatsChoice } from "./repeats-choice";
import { RotationFields } from "./rotation-fields";
import { useShiftWords } from "./use-shift-words";

interface ShiftFieldsProps {
  form: ReturnType<typeof useShiftDraft>;
  /**
   * A new Shift also takes its names, in a `FormProvider` around these fields, and says how it
   * repeats; new hours of a saved one do not.
   */
  name?: { busy: boolean; refusal: NameRefusal | null };
  /** What is wrong with the usual hours, already translated. */
  usualProblem: string | null;
  nightProblem: string | null;
  badCount: Record<"on" | "nights" | "off", boolean>;
  badTotal: boolean;
}

/** What is typed once for all the days: hours, counts and holidays, and a new Shift's name. */
export function ShiftFields(props: ShiftFieldsProps) {
  const { form, name, badCount, badTotal } = props;
  const { usualProblem, nightProblem } = props;
  const { t } = useTranslation("organization");
  const words = useShiftWords();
  const { draft } = form;
  const nights = worksNights(draft);
  const heading = "flex items-center gap-1.5 text-sm font-semibold";
  return (
    <div className="space-y-5">
      {name && (
        <>
          <EntryNameFields
            idPrefix="shift"
            label={t("shifts.field.name")}
            requiredMessage={t("shifts.error.name")}
            busy={name.busy}
            refusal={name.refusal}
          />
          <RepeatsChoice value={draft.repeats} onChange={form.setRepeats} />
        </>
      )}

      {/* A Rotation's counts come first: they call for the hours below them. */}
      {draft.repeats === "rotation" && (
        <RotationFields
          pattern={draft.pattern}
          badCount={badCount}
          badTotal={badTotal}
          onChange={form.setPattern}
          onPreset={form.setPreset}
        />
      )}

      <HoursFields
        title={t(nights ? "shifts.dayHours" : "shifts.usualHours")}
        topic={nights ? "dayHours" : "usualHours"}
        periods={draft.usual}
        onChange={form.setUsual}
        problem={usualProblem}
        // With nights in the cycle each set of hours has its own boxes.
        quick={!nights}
        about={<About topic="secondPeriod" name={t("shifts.secondPeriod")} />}
      />
      {nights && (
        <HoursFields
          title={t("shifts.nightHours")}
          topic="nightHours"
          periods={draft.night}
          onChange={form.setNight}
          problem={nightProblem}
        />
      )}

      {draft.repeats === "week" && (
        <div className="space-y-2">
          <p className={heading}>
            {t("shifts.workingDays")}
            <About topic="workingDays" name={t("shifts.workingDays")} />
          </p>
          <div role="group" aria-label={t("shifts.workingDays")} className="flex flex-wrap gap-1">
            {WEEK_DAYS.map((day) => (
              <Button
                key={day}
                intent="action"
                size="sm"
                aria-label={words.dayName(day)}
                pressed={draft.week[day]?.off === false}
                onClick={() => form.toggleDay(day)}
              >
                {words.shortDayName(day)}
              </Button>
            ))}
          </div>
        </div>
      )}

      <div className="flex items-center gap-1.5">
        <label className="flex items-center gap-2 text-sm font-semibold">
          <input
            type="checkbox"
            className="size-4 accent-[var(--color-primary)]"
            checked={draft.worksOnHolidays}
            onChange={(event) => form.setWorksOnHolidays(event.target.checked)}
          />
          {t("shifts.worksOnHolidays")}
        </label>
        <About topic="holidays" name={t("shifts.worksOnHolidays")} />
      </div>
    </div>
  );
}
