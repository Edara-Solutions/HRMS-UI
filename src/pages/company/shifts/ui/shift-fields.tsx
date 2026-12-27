import type { Ref } from "react";
import { useTranslation } from "react-i18next";

import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";

import { WEEK_DAYS } from "../model/shift-week";
import type { useShiftDraft } from "../model/use-shift-draft";
import { About } from "./about";
import { PeriodFields } from "./period-fields";
import { useShiftWords } from "./use-shift-words";

interface ShiftFieldsProps {
  form: ReturnType<typeof useShiftDraft>;
  nameRef: Ref<HTMLInputElement>;
  nameError: string | null;
  /** What is wrong with the usual hours, already translated. */
  usualProblem: string | null;
}

/** What is typed once for the whole week: name, usual hours, working days and holidays. */
export function ShiftFields({ form, nameRef, nameError, usualProblem }: ShiftFieldsProps) {
  const { t } = useTranslation("organization");
  const words = useShiftWords();
  const { draft } = form;
  const heading = "flex items-center gap-1.5 text-sm font-semibold";
  return (
    <div className="space-y-5">
      <div className="space-y-1.5">
        <Label htmlFor="shift-name">{t("shifts.field.name")}</Label>
        <Input
          ref={nameRef}
          id="shift-name"
          maxLength={120}
          dir={draft.name ? "auto" : undefined}
          value={draft.name}
          aria-invalid={Boolean(nameError)}
          aria-describedby={nameError ? "shift-name-error" : undefined}
          onChange={(event) => form.setName(event.target.value)}
        />
        {nameError && (
          <p id="shift-name-error" role="alert" className="text-xs text-[var(--color-danger)]">
            {nameError}
          </p>
        )}
      </div>

      <div className="space-y-2">
        <p className={heading}>
          {t("shifts.usualHours")}
          <About topic="usualHours" name={t("shifts.usualHours")} />
        </p>
        <PeriodFields
          periods={draft.usual}
          what={t("shifts.usualHours")}
          problemId={usualProblem ? "usual-hours-problem" : undefined}
          onChange={form.setUsual}
          about={<About topic="secondPeriod" name={t("shifts.secondPeriod")} />}
        />
        {usualProblem && (
          <p
            id="usual-hours-problem"
            role="alert"
            data-problem
            tabIndex={-1}
            className="text-xs text-[var(--color-danger)]"
          >
            {usualProblem}
          </p>
        )}
      </div>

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
              pressed={draft.days[day]?.off === false}
              onClick={() => form.toggleDay(day)}
            >
              {words.shortDayName(day)}
            </Button>
          ))}
        </div>
      </div>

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
