import { useTranslation } from "react-i18next";

import { Button } from "@/shared/ui/button";

import type { Repeats } from "../model/shift-week";
import { About } from "./about";

interface RepeatsChoiceProps {
  value: Repeats;
  onChange: (repeats: Repeats) => void;
}

export function RepeatsChoice({ value, onChange }: RepeatsChoiceProps) {
  const { t } = useTranslation("organization");
  return (
    <div className="space-y-2">
      <p className="flex items-center gap-1.5 text-sm font-semibold">
        {t("shifts.repeats.label")}
        <About topic="repeats" name={t("shifts.repeats.label")} />
      </p>
      <div role="group" aria-label={t("shifts.repeats.label")} className="flex gap-1">
        <Button
          intent="action"
          size="sm"
          pressed={value === "week"}
          onClick={() => onChange("week")}
        >
          {t("shifts.repeats.week")}
        </Button>
        <Button
          intent="action"
          size="sm"
          pressed={value === "rotation"}
          onClick={() => onChange("rotation")}
        >
          {t("shifts.repeats.rotation")}
        </Button>
      </div>
    </div>
  );
}
