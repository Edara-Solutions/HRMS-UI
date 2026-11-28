import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { RotateCcw } from "lucide-react";
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  platformCompanyOperations as operations,
  platformQueryKey,
  sendPlatformCommand,
  usePlatformAccess,
  usePlatformMutationRecovery,
} from "@/shared/api";
import { Button } from "@/shared/ui/button";
import { Dialog, DialogDescription, DialogTitle, useDialogIds } from "@/shared/ui/dialog";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";
/** Deleted records are absent from reads. Recovery requires a known public ID, without inferring deletion from CLOSED. */
export function RestoreCompany() {
  const { t } = useTranslation("platform-companies");
  const access = usePlatformAccess();
  const recover = usePlatformMutationRecovery();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [publicId, setPublicId] = useState("");
  const [open, setOpen] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [feedback, setFeedback] = useState<string>();
  const { titleId, descriptionId } = useDialogIds();
  const locked = useRef(false);
  const available = access.availability(operations.restore.key);
  const reconcile = () =>
    queryClient.invalidateQueries({
      queryKey: platformQueryKey(access.user?.publicId ?? "", operations.companies),
    });
  const mutation = useMutation({
    retry: false,
    mutationFn: async () => {
      if (access.availability(operations.restore.key).state !== "enabled")
        throw new Error("Authority changed");
      await sendPlatformCommand(operations.restore, { params: { publicId }, body: {} });
    },
    onSuccess: async () => {
      setOpen(false);
      await navigate({ to: "/platform/companies/$publicId", params: { publicId } });
    },
    onError: async (error) => {
      const outcome = await recover(error);
      setFeedback(t(`outcome.${outcome.kind}`));
    },
    onSettled: async () => {
      await reconcile();
      locked.current = false;
      setConfirming(false);
    },
  });
  if (available.state === "hidden") return null;
  const close = () => {
    if (!locked.current) setOpen(false);
  };
  const start = () => {
    setPublicId("");
    setConfirming(false);
    if (!mutation.isError) setFeedback(undefined);
    setOpen(true);
  };
  return (
    <>
      <Button
        intent="action"
        leadingIcon={<RotateCcw size={15} aria-hidden="true" />}
        disabled={available.state !== "enabled"}
        onClick={start}
      >
        {t("restore.title")}
      </Button>
      <Dialog
        open={open}
        onClose={close}
        dismissible={!mutation.isPending}
        titleId={titleId}
        descriptionId={descriptionId}
        className="max-w-lg space-y-4"
      >
        <DialogTitle id={titleId}>{t("restore.title")}</DialogTitle>
        <DialogDescription id={descriptionId}>{t("restore.description")}</DialogDescription>
        <form
          className="space-y-3"
          onSubmit={(event) => {
            event.preventDefault();
            if (locked.current || available.state !== "enabled" || mutation.isError) return;
            if (confirming) {
              locked.current = true;
              mutation.mutate();
              return;
            }
            const result = operations.restore.requestSchema.shape.params.safeParse({
              publicId: publicId.trim(),
            });
            if (result.success) {
              setPublicId(result.data.publicId);
              setFeedback(undefined);
              setConfirming(true);
            } else setFeedback(t("restore.invalidId"));
          }}
        >
          {confirming ? (
            <p
              role="status"
              tabIndex={-1}
              ref={(message) => message?.focus()}
              className="rounded-[var(--radius-md)] bg-[var(--color-surface-2)] p-3 text-sm [overflow-wrap:anywhere]"
            >
              {t("confirm.restore", { name: publicId })}
            </p>
          ) : (
            <div className="space-y-1.5">
              <Label htmlFor="restore-public-id">{t("restore.publicId")}</Label>
              <Input
                id="restore-public-id"
                value={publicId}
                dir="ltr"
                aria-invalid={!!feedback && !mutation.isError}
                aria-describedby={feedback ? "restore-feedback" : undefined}
                onChange={(event) => {
                  setPublicId(event.target.value);
                  if (!mutation.isError) setFeedback(undefined);
                }}
              />
            </div>
          )}
          {feedback && (
            <p id="restore-feedback" role="alert">
              {feedback}
            </p>
          )}
          <div className="flex flex-wrap justify-end gap-2">
            <Button
              intent="dismissive"
              disabled={mutation.isPending}
              onClick={confirming ? () => setConfirming(false) : close}
            >
              {t(confirming ? "restore.changeId" : "cancel")}
            </Button>
            {mutation.isError ? (
              <Button
                intent="action"
                onClick={async () => {
                  await reconcile();
                  mutation.reset();
                  setFeedback(undefined);
                }}
              >
                {t("reconcile")}
              </Button>
            ) : (
              <Button
                intent="cta"
                type="submit"
                isLoading={mutation.isPending}
                disabled={available.state !== "enabled" || mutation.isPending}
              >
                {t(confirming ? "action.restore" : "restore.continue")}
              </Button>
            )}
          </div>
        </form>
      </Dialog>
    </>
  );
}
