import { useNavigate } from "@tanstack/react-router";
import { Plus } from "lucide-react";
import { useTranslation } from "react-i18next";

import { useCompanyAccess } from "@/shared/api";
import { Button } from "@/shared/ui/button";
import { Card } from "@/shared/ui/card";

/** Said over the list while the Company has no Shift to assign. */
export function NoShiftsNotice() {
  const { t } = useTranslation("shift-assignments");
  const navigate = useNavigate();
  const access = useCompanyAccess();
  const canAddShift = access.availability("POST /api/v1/company/shifts").state === "enabled";
  return (
    <Card as="section" className="flex flex-wrap items-center justify-between gap-3 p-4">
      <div>
        <h2 className="text-sm font-semibold">{t("noShifts.title")}</h2>
        <p className="text-xs text-[var(--color-text-muted)]">{t("noShifts.hint")}</p>
      </div>
      {canAddShift && (
        <Button
          intent="action"
          size="sm"
          leadingIcon={<Plus aria-hidden="true" size={15} />}
          onClick={() => void navigate({ to: "/company/shifts/new" })}
        >
          {t("noShifts.add")}
        </Button>
      )}
    </Card>
  );
}
