import { useTranslation } from "react-i18next";

import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";

import {
  parseCount,
  type Pattern,
  ROTATION_DAY_LIMIT,
  ROTATION_PRESETS,
  type RotationPreset,
} from "../model/shift-week";
import { About } from "./about";
import { Problem } from "./problem";

const sides = ["on", "nights", "off"] as const;
const labels = {
  on: "shifts.rotation.daysOn",
  nights: "shifts.rotation.nightsOn",
  off: "shifts.rotation.daysOff",
} as const;

interface RotationFieldsProps {
  pattern: Pattern;
  /** Which counts are not a whole number. */
  badCount: Record<(typeof sides)[number], boolean>;
  /** The three counts together make no cycle. */
  badTotal: boolean;
  onChange: (pattern: Pattern) => void;
  onPreset: (preset: RotationPreset) => void;
}

/** A Rotation's days, nights and days off, typed or taken from a common pattern. */
export function RotationFields(props: RotationFieldsProps) {
  const { pattern, badCount, badTotal, onChange, onPreset } = props;
  const { t } = useTranslation("organization");
  const totalProblem = badTotal ? t("shifts.problem.length", { limit: ROTATION_DAY_LIMIT }) : null;
  return (
    <div className="space-y-2">
      <p className="flex items-center gap-1.5 text-sm font-semibold">
        {t("shifts.repeats.rotation")}
        <About topic="rotation" name={t("shifts.repeats.rotation")} />
      </p>
      <div role="group" aria-label={t("shifts.rotation.presets")} className="flex flex-wrap gap-1">
        {ROTATION_PRESETS.map((preset) => (
          <Button
            key={`${preset.on}-${preset.nights}-${preset.off}`}
            intent="action"
            size="sm"
            pressed={sides.every((side) => parseCount(pattern[side]) === preset[side])}
            onClick={() => onPreset(preset)}
          >
            {preset.nights
              ? t("shifts.rotation.dayNightPreset")
              : t("shifts.rotation.preset", { on: preset.on, off: preset.off })}
          </Button>
        ))}
      </div>
      <div className="grid grid-cols-3 items-start gap-2">
        {sides.map((side) => {
          const problem = badCount[side] ? t("shifts.problem.count") : null;
          const id = `rotation-days-${side}`;
          return (
            <div key={side} className="space-y-1.5">
              <Label htmlFor={id}>{t(labels[side])}</Label>
              {/* A text box: a number box takes no Arabic-Indic digits and hides what it refuses. */}
              <Input
                id={id}
                inputMode="numeric"
                value={pattern[side]}
                aria-invalid={Boolean(problem || totalProblem)}
                aria-describedby={
                  problem ? `${id}-problem` : totalProblem ? "cycle-length-problem" : undefined
                }
                onChange={(event) => onChange({ ...pattern, [side]: event.target.value })}
              />
              {problem && <Problem id={`${id}-problem`}>{problem}</Problem>}
            </div>
          );
        })}
      </div>
      {totalProblem && <Problem id="cycle-length-problem">{totalProblem}</Problem>}
    </div>
  );
}
