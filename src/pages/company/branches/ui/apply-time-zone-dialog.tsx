import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { useCompanyMutationRecovery } from "@/shared/api";
import { Button } from "@/shared/ui/button";
import { Dialog, DialogDescription, DialogTitle, useDialogIds } from "@/shared/ui/dialog";
import { Label } from "@/shared/ui/label";
import { TimeZoneSelect } from "@/shared/ui/time-zone-select";

import { applyBranchTimeZone, type Branch } from "../api/company-branches";

interface ApplyTimeZoneDialogProps {
  open: boolean;
  branches: readonly Branch[];
  onClose: () => void;
  onApplied: (changed: number) => void;
}

/** Gives every Branch one timezone, after saying how many Branches it will move. */
export function ApplyTimeZoneDialog({
  open,
  branches,
  onClose,
  onApplied,
}: ApplyTimeZoneDialogProps) {
  const { t } = useTranslation("organization");
  const { titleId, descriptionId } = useDialogIds();
  const recover = useCompanyMutationRecovery();
  const [timeZone, setTimeZone] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const apply = useMutation({
    retry: false,
    mutationFn: applyBranchTimeZone,
    onSuccess: (changed) => {
      setFailure(null);
      onApplied(changed);
    },
    onError: async (error) => {
      const outcome = await recover(error);
      setFailure(t(`branches.outcome.${outcome.kind}`));
    },
  });
  const changing = branches.filter((branch) => branch.timeZone !== timeZone).length;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      titleId={titleId}
      descriptionId={descriptionId}
      dismissible={!apply.isPending}
    >
      <DialogTitle id={titleId}>{t("branches.timeZone.applyTitle")}</DialogTitle>
      <DialogDescription id={descriptionId}>
        {t("branches.timeZone.applyDescription")}
      </DialogDescription>
      <div className="mt-4 space-y-3">
        <div className="space-y-1.5">
          <Label htmlFor="apply-time-zone">{t("branches.timeZone.applyField")}</Label>
          <TimeZoneSelect
            id="apply-time-zone"
            value={timeZone}
            onChange={setTimeZone}
            inheritLabel={t("branches.timeZone.inherit")}
            placeholder={t("timeZone.choose")}
            searchPlaceholder={t("timeZone.search")}
            emptyText={t("timeZone.empty")}
            disabled={apply.isPending}
          />
        </div>
        <p className="text-sm text-[var(--color-text-muted)]">
          {t("branches.timeZone.applyCount", { changing, total: branches.length })}
        </p>
        {failure ? (
          <p role="alert" className="text-sm">
            {failure}
          </p>
        ) : null}
        <div className="flex flex-wrap justify-end gap-2">
          <Button intent="dismissive" onClick={onClose} disabled={apply.isPending}>
            {t("state.cancel")}
          </Button>
          <Button
            intent="cta"
            isLoading={apply.isPending}
            disabled={apply.isPending || changing === 0}
            onClick={() => apply.mutate(timeZone)}
          >
            {t("branches.timeZone.apply")}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
