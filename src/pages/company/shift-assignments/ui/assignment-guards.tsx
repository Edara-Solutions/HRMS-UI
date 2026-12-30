import { useBlocker } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import { ConfirmDialog } from "@/shared/ui/confirm-dialog";

interface LeavePageGuardProps {
  unsaved: boolean;
  saving: boolean;
}

/** Asks before the page is left with a changed form. Filtering keeps the form, so it passes. */
export function LeavePageGuard({ unsaved, saving }: LeavePageGuardProps) {
  const { t } = useTranslation("shift-assignments");
  // Kept from when the question was asked, so its words do not change while it closes.
  const [aboutSave, setAboutSave] = useState(false);
  const blocker = useBlocker({
    shouldBlockFn: ({ current, next }) => {
      const ask = unsaved && current.pathname !== next.pathname;
      if (ask) setAboutSave(saving);
      return ask;
    },
    enableBeforeUnload: () => unsaved,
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
      title={t(aboutSave ? "leave.savingTitle" : "leave.title")}
      description={t(aboutSave ? "leave.savingDescription" : "leave.description")}
      confirmLabel={t("leave.confirm")}
      cancelLabel={t("leave.stay")}
      onClose={() => blocker.reset?.()}
      onConfirm={() => blocker.proceed?.()}
    />
  );
}
