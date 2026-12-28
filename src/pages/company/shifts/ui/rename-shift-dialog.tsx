import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";

import { type entryNameDraft, EntryNameForm } from "@/features/company-entry-names";
import { companyShiftsQuery } from "@/features/company-shifts";
import {
  classifyMutationFailure,
  useCompanyAccess,
  useCompanyMutationRecovery,
} from "@/shared/api";
import { Dialog, DialogTitle, useDialogIds } from "@/shared/ui/dialog";

import { companyShiftQuery, renameShift, type Shift } from "../api/company-shifts";
import { useNameRefusal } from "./use-name-refusal";
import { useSendOnce } from "./use-send-once";

interface RenameShiftDialogProps {
  /** The Shift being renamed; the dialog is closed without one. */
  shift: Shift | null;
  onClose: () => void;
  onRenamed?: () => void;
}

export function RenameShiftDialog({ shift, onClose, onRenamed }: RenameShiftDialogProps) {
  const { t } = useTranslation("organization");
  const { titleId } = useDialogIds();
  const access = useCompanyAccess();
  const recover = useCompanyMutationRecovery();
  const queryClient = useQueryClient();
  const identity = access.user?.publicId ?? "";
  const update = access.availability("PATCH /api/v1/company/shifts/{shiftPublicId}");
  // Read to tell which of the two names another Shift has.
  const list = useQuery({
    ...companyShiftsQuery(identity),
    enabled: Boolean(identity) && shift !== null,
  });
  const names = useNameRefusal(list.data?.items, shift?.publicId ?? "");

  const mutation = useMutation({
    retry: false,
    mutationFn: ({
      publicId,
      patch,
    }: Parameters<typeof renameShift>[0] & { draft: ReturnType<typeof entryNameDraft> }) =>
      renameShift({ publicId, patch }),
    onSuccess: (renamed) => {
      queryClient.setQueryData(companyShiftQuery(identity, renamed.publicId).queryKey, renamed);
      onRenamed?.();
      close();
    },
    onError: async (error, { draft }) => {
      await recover(error);
      names.refuse(error, draft);
    },
    // After any failure the Shift may have changed or be gone, and the page behind must say so.
    onSettled: (_, __, { publicId }) =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: companyShiftsQuery(identity).queryKey }),
        queryClient.invalidateQueries({
          queryKey: companyShiftQuery(identity, publicId).queryKey,
        }),
      ]),
  });

  const once = useSendOnce(mutation.mutateAsync);
  const failureRef = useRef<HTMLParagraphElement>(null);

  function close() {
    mutation.reset();
    names.clear();
    onClose();
  }

  const { error } = mutation;
  const refusal = names.of(error);
  const failure =
    error && !refusal ? t(`shifts.outcome.${classifyMutationFailure(error).kind}`) : null;
  // What had focus was disabled while saving.
  useEffect(() => {
    if (failure) failureRef.current?.focus();
  }, [failure]);

  return (
    <Dialog
      open={shift !== null}
      onClose={close}
      titleId={titleId}
      dismissible={!mutation.isPending}
    >
      <DialogTitle id={titleId}>{t("shifts.rename")}</DialogTitle>
      {shift && (
        <EntryNameForm
          key={shift.publicId}
          idPrefix="rename-shift"
          label={t("shifts.field.name")}
          requiredMessage={t("shifts.error.name")}
          saveLabel={t("shifts.saveName")}
          initial={shift}
          busy={mutation.isPending}
          saveDisabled={update.state !== "enabled"}
          refusal={refusal}
          onCancel={close}
          onSubmit={(draft, patch) => {
            names.clear();
            once.send({ publicId: shift.publicId, patch, draft });
          }}
        />
      )}
      {shift && failure && (
        <p ref={failureRef} role="alert" tabIndex={-1} className="mt-2 text-sm">
          {failure}
        </p>
      )}
    </Dialog>
  );
}
