import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";

import { usePreferencesStore } from "@/shared/config";
import { entryName } from "@/shared/i18n";
import { Button } from "@/shared/ui/button";
import { Dialog, DialogDescription, DialogTitle, useDialogIds } from "@/shared/ui/dialog";

import type { Level } from "../api/company-levels";

interface LevelDeleteDialogProps {
  level: Level | null;
  busy: boolean;
  disabled: boolean;
  failure: string | null;
  onClose: () => void;
  onConfirm: (level: Level) => void;
}

/** Asks for one confirmation, or explains why a held Level cannot be deleted. */
export function LevelDeleteDialog({
  level,
  busy,
  disabled,
  failure,
  onClose,
  onConfirm,
}: LevelDeleteDialogProps) {
  const { t } = useTranslation("organization");
  const locale = usePreferencesStore((state) => state.locale);
  const { titleId, descriptionId } = useDialogIds();
  const name = level ? entryName(level, locale) : "";
  const held = level !== null && level.heldBy > 0;
  const close = useRef<HTMLButtonElement>(null);

  // A refused delete removes the button that had focus. Close takes it once it is enabled.
  useEffect(() => {
    if (held && !busy) close.current?.focus();
  }, [held, busy]);

  return (
    <Dialog
      open={level !== null}
      onClose={onClose}
      dismissible={!busy}
      titleId={titleId}
      descriptionId={descriptionId}
      className="max-w-sm"
    >
      {level && (
        <>
          <DialogTitle id={titleId}>{t("levels.deleteNamed", { name })}</DialogTitle>
          <DialogDescription id={descriptionId} role={held || failure ? "alert" : undefined}>
            {held
              ? t("levels.held", { count: level.heldBy, name })
              : (failure ?? t("levels.confirmDelete", { name }))}
          </DialogDescription>
          <div className="mt-6 flex flex-wrap items-center justify-end gap-2">
            <Button ref={close} intent="dismissive" onClick={onClose} disabled={busy}>
              {t(held ? "levels.close" : "state.cancel")}
            </Button>
            {!held && (
              <Button
                intent="destructive"
                isLoading={busy}
                disabled={disabled}
                onClick={() => onConfirm(level)}
              >
                {t("levels.delete")}
              </Button>
            )}
          </div>
        </>
      )}
    </Dialog>
  );
}
