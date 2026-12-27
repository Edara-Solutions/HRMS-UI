import { useBlocker } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import { ConfirmDialog } from "@/shared/ui/confirm-dialog";

interface LeaveGuardProps {
  unsaved: () => boolean;
  saving: boolean;
}

/** Asks before a page with unsaved changes is left, by a link or by closing the tab. */
export function LeaveGuard({ unsaved, saving }: LeaveGuardProps) {
  const { t } = useTranslation("organization");
  // Kept from when the question was asked, so its words do not change while it closes.
  const [aboutSave, setAboutSave] = useState(false);
  const blocker = useBlocker({
    shouldBlockFn: () => {
      const ask = unsaved();
      if (ask) setAboutSave(saving);
      return ask;
    },
    enableBeforeUnload: unsaved,
    withResolver: true,
  });
  // A question about a running save is over once the save is.
  const moot = blocker.status === "blocked" && aboutSave && !saving;
  useEffect(() => {
    if (moot) blocker.reset?.();
  }, [moot, blocker]);
  return (
    <ConfirmDialog
      open={blocker.status === "blocked"}
      title={t(aboutSave ? "shifts.leave.savingTitle" : "shifts.leave.title")}
      description={t(aboutSave ? "shifts.leave.savingDescription" : "shifts.leave.description")}
      confirmLabel={t("shifts.leave.confirm")}
      cancelLabel={t(aboutSave ? "shifts.leave.stayHere" : "shifts.leave.stay")}
      onClose={() => blocker.reset?.()}
      onConfirm={() => blocker.proceed?.()}
    />
  );
}
