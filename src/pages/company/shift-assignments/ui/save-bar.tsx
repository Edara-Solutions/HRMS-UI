import { useTranslation } from "react-i18next";

import type { DateProblem } from "@/features/company-shifts";
import { Button } from "@/shared/ui/button";

interface SaveBarProps {
  label: string;
  shiftChosen: boolean;
  problems: { from?: DateProblem; to?: DateProblem };
  saving: boolean;
  disabled: boolean;
  onSave: () => void;
}

/** Save, and under it what the form still waits for. */
export function SaveBar({ label, shiftChosen, problems, saving, disabled, onSave }: SaveBarProps) {
  const { t } = useTranslation(["shift-assignments", "organization"]);
  const missingDate = problems.from?.code === "missing" || problems.to?.code === "missing";
  const missingPart = !shiftChosen
    ? t("panel.shiftMissing")
    : missingDate
      ? t("organization:shifts.when.missing")
      : null;
  return (
    <div className="space-y-1.5 border-t border-[var(--color-border)] pt-3">
      <Button size="block" isLoading={saving} disabled={saving || disabled} onClick={onSave}>
        {label}
      </Button>
      {missingPart && <p className="text-xs text-[var(--color-text-muted)]">{missingPart}</p>}
    </div>
  );
}
