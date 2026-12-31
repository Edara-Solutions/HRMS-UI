import { useTranslation } from "react-i18next";

import { LeaveGuard as UnsavedGuard } from "@/shared/ui/leave-guard";

interface LeaveGuardProps {
  unsaved: () => boolean;
  saving: boolean;
}

/** The question asked before a Shift form with unsaved changes is left. */
export function LeaveGuard({ unsaved, saving }: LeaveGuardProps) {
  const { t } = useTranslation("organization");
  return (
    <UnsavedGuard
      unsaved={unsaved}
      saving={saving}
      words={{
        title: t("shifts.leave.title"),
        description: t("shifts.leave.description"),
        confirm: t("shifts.leave.confirm"),
        stay: t("shifts.leave.stay"),
        savingTitle: t("shifts.leave.savingTitle"),
        savingDescription: t("shifts.leave.savingDescription"),
        savingStay: t("shifts.leave.stayHere"),
      }}
    />
  );
}
