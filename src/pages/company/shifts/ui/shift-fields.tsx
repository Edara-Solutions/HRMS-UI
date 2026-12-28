import type { Ref } from "react";
import { useTranslation } from "react-i18next";

import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";

import { WEEK_DAYS, worksNights } from "../model/shift-week";
import type { useShiftDraft } from "../model/use-shift-draft";
import { About } from "./about";
import { HoursFields } from "./hours-fields";
import { RepeatsChoice } from "./repeats-choice";
import { RotationFields } from "./rotation-fields";
import { useShiftWords } from "./use-shift-words";

interface ShiftFieldsProps {
  form: ReturnType<typeof useShiftDraft>;
  /** A new Shift also takes a name and says how it repeats; new hours of a saved one do not. */
  name?: { ref: Ref<HTMLInputElement>; error: string | null };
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
          <div className="space-y-1.5">
            <Label htmlFor="shift-name">{t("shifts.field.name")}</Label>
            <Input
              ref={name.ref}
              id="shift-name"
              maxLength={120}
              dir={draft.name ? "auto" : undefined}
              value={draft.name}
              aria-invalid={Boolean(name.error)}
              aria-describedby={name.error ? "shift-name-error" : undefined}
              onChange={(event) => form.setName(event.target.value)}
            />
            {name.error && (
              <p id="shift-name-error" role="alert" className="text-xs text-[var(--color-danger)]">
                {name.error}
              </p>
            )}
          </div>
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
