import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";

import { companyShiftsQuery } from "@/features/company-shifts";
import {
  classifyMutationFailure,
  useCompanyAccess,
  useCompanyMutationRecovery,
} from "@/shared/api";
import { usePreferencesStore } from "@/shared/config";
import { entryName } from "@/shared/i18n";
import { ConfirmDialog } from "@/shared/ui/confirm-dialog";

import { companyShiftQuery, deleteShift, type Shift } from "../api/company-shifts";
import { useSendOnce } from "./use-send-once";

interface DeleteShiftDialogProps {
  /** The Shift being deleted; the dialog is closed without one. */
  shift: Shift | null;
  onClose: () => void;
  onDeleted: () => void | Promise<void>;
}

export function DeleteShiftDialog({ shift, onClose, onDeleted }: DeleteShiftDialogProps) {
  const { t } = useTranslation("organization");
  const access = useCompanyAccess();
  const recover = useCompanyMutationRecovery();
  const locale = usePreferencesStore((state) => state.locale);
  const queryClient = useQueryClient();
  const identity = access.user?.publicId ?? "";
  const failureRef = useRef<HTMLParagraphElement>(null);
  const remove = access.availability("DELETE /api/v1/company/shifts/{shiftPublicId}");

  const mutation = useMutation({
    retry: false,
    mutationFn: deleteShift,
    onSuccess: async (_, publicId) => {
      close();
      await onDeleted();
      // Going back must ask the server, not show what was read before.
      queryClient.removeQueries({ queryKey: companyShiftQuery(identity, publicId).queryKey });
    },
    onError: async (error, publicId) => {
      await recover(error);
      await queryClient.invalidateQueries({
        queryKey: companyShiftQuery(identity, publicId).queryKey,
      });
    },
    onSettled: () =>
      queryClient.invalidateQueries({ queryKey: companyShiftsQuery(identity).queryKey }),
  });

  const once = useSendOnce(mutation.mutateAsync);

  function close() {
    mutation.reset();
    onClose();
  }

  const kind = mutation.error ? classifyMutationFailure(mutation.error).kind : null;
  // The shared words for an uncertain outcome speak of saving.
  const failure = kind && t(`shifts.outcome.${kind === "uncertain" ? "uncertainDelete" : kind}`);
  // The confirm button that had focus was disabled while deleting.
  useEffect(() => {
    if (failure) failureRef.current?.focus();
  }, [failure]);

  return (
    <ConfirmDialog
      open={shift !== null}
      title={t("shifts.delete")}
      description={t("shifts.confirmDelete", { name: shift && entryName(shift, locale) })}
      cancelLabel={t("state.cancel")}
      confirmLabel={t("shifts.delete")}
      tone="destructive"
      isLoading={mutation.isPending}
      confirmDisabled={remove.state !== "enabled"}
      onClose={close}
      onConfirm={() => {
        if (shift && remove.state === "enabled") once.send(shift.publicId);
      }}
    >
      {failure && (
        <p ref={failureRef} role="alert" tabIndex={-1} className="mt-3 text-sm">
          {failure}
        </p>
      )}
    </ConfirmDialog>
  );
}
