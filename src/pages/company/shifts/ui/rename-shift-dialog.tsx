import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import { useForm, useWatch } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { z } from "zod";

import { entryNameShape } from "@/features/company-entry-names";
import { companyShiftsQuery } from "@/features/company-shifts";
import {
  classifyMutationFailure,
  useCompanyAccess,
  useCompanyMutationRecovery,
} from "@/shared/api";
import { Button } from "@/shared/ui/button";
import { Dialog, DialogTitle, useDialogIds } from "@/shared/ui/dialog";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";

import {
  companyShiftQuery,
  isNameInUse,
  refusedShiftFields,
  renameShift,
  type Shift,
} from "../api/company-shifts";
import { useSendOnce } from "./use-send-once";

const renameSchema = z.object({ name: entryNameShape.name });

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

  const mutation = useMutation({
    retry: false,
    mutationFn: renameShift,
    onSuccess: (renamed) => {
      queryClient.setQueryData(companyShiftQuery(identity, renamed.publicId).queryKey, renamed);
      onRenamed?.();
      close();
    },
    onError: recover,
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

  function close() {
    mutation.reset();
    onClose();
  }

  const { error } = mutation;
  const refusal = isNameInUse(error)
    ? t("shifts.duplicate")
    : refusedShiftFields(error).length > 0
      ? t("shifts.error.nameRefused")
      : null;

  return (
    <Dialog
      open={shift !== null}
      onClose={close}
      titleId={titleId}
      dismissible={!mutation.isPending}
    >
      <DialogTitle id={titleId}>{t("shifts.rename")}</DialogTitle>
      {shift && (
        <RenameForm
          key={shift.publicId}
          current={shift.name}
          busy={mutation.isPending}
          disabled={update.state !== "enabled"}
          refused={refusal ? { name: mutation.variables?.name, message: refusal } : null}
          failure={
            error && !refusal ? t(`shifts.outcome.${classifyMutationFailure(error).kind}`) : null
          }
          onCancel={close}
          onSubmit={(name) => once.send({ publicId: shift.publicId, name })}
        />
      )}
    </Dialog>
  );
}

interface RenameFormProps {
  current: string;
  busy: boolean;
  disabled: boolean;
  /** A refusal of the name itself, with the name that was sent. */
  refused: { name?: string; message: string } | null;
  failure: string | null;
  onCancel: () => void;
  onSubmit: (name: string) => void;
}

function RenameForm({
  current,
  busy,
  disabled,
  refused,
  failure,
  onCancel,
  onSubmit,
}: RenameFormProps) {
  const { t } = useTranslation("organization");
  const form = useForm<z.input<typeof renameSchema>>({
    resolver: zodResolver(renameSchema),
    // A name nobody typed follows the record as it is read again.
    values: { name: current },
    resetOptions: { keepDirtyValues: true },
  });
  const { isDirty, errors } = form.formState;
  const name = useWatch({ control: form.control, name: "name" });
  const failureRef = useRef<HTMLParagraphElement>(null);
  const code = errors.name?.message;
  const message =
    code === "required"
      ? t("shifts.error.name")
      : code === "tooLong"
        ? t("names.error.tooLong")
        : refused && refused.name === name.trim()
          ? refused.message
          : null;
  const refusedName = !busy && refused !== null;
  const canSave = !busy && !disabled && isDirty;
  const { setFocus } = form;

  // What had focus was disabled while saving.
  useEffect(() => {
    if (refusedName) setFocus("name");
  }, [refusedName, setFocus]);
  useEffect(() => {
    if (failure) failureRef.current?.focus();
  }, [failure]);

  return (
    <form
      noValidate
      className="mt-4 space-y-4"
      onSubmit={form.handleSubmit((values) => {
        if (canSave) onSubmit(values.name.trim());
      })}
    >
      <div className="space-y-1.5">
        <Label htmlFor="rename-shift">{t("shifts.field.name")}</Label>
        <Input
          id="rename-shift"
          maxLength={120}
          dir="auto"
          disabled={busy}
          aria-invalid={Boolean(message)}
          aria-describedby={message ? "rename-shift-error" : undefined}
          {...form.register("name")}
        />
        {message && (
          <p id="rename-shift-error" role="alert" className="text-xs text-[var(--color-danger)]">
            {message}
          </p>
        )}
      </div>
      {failure && (
        <p ref={failureRef} role="alert" tabIndex={-1} className="text-sm">
          {failure}
        </p>
      )}
      <div className="flex flex-wrap justify-end gap-2">
        <Button intent="dismissive" onClick={onCancel} disabled={busy}>
          {t("state.cancel")}
        </Button>
        <Button type="submit" intent="cta" isLoading={busy} disabled={!canSave}>
          {t("shifts.saveName")}
        </Button>
      </div>
    </form>
  );
}
