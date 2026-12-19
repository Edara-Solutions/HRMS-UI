import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Building2, Plus } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { companyBranchesQuery } from "@/features/company-branch-picker";
import {
  isCompanyBlocked,
  OperationRefusal,
  useCompanyAccess,
  useCompanyMutationRecovery,
} from "@/shared/api";
import { useCompanyDelegation } from "@/shared/auth";
import { Button } from "@/shared/ui/button";
import { Card } from "@/shared/ui/card";
import { CompanyAccessNotice } from "@/shared/ui/company-access-notice";
import { ConfirmDialog } from "@/shared/ui/confirm-dialog";
import { DataTable } from "@/shared/ui/data-table";
import { Dialog, DialogDescription, DialogTitle, useDialogIds } from "@/shared/ui/dialog";
import { EmptyState } from "@/shared/ui/empty-state";
import { InfoTip } from "@/shared/ui/info-tip";
import { Skeleton } from "@/shared/ui/skeleton";

import { type Branch, companyBranchQuery, runBranchMutation } from "../api/company-branches";
import { ApplyTimeZoneDialog } from "./apply-time-zone-dialog";
import { BranchForm } from "./branch-form";

type BranchDialog = { kind: "add" } | { kind: "view"; branch: Branch };

export function CompanyBranchesPage() {
  const { t } = useTranslation("organization");
  const access = useCompanyAccess();
  const recover = useCompanyMutationRecovery();
  const queryClient = useQueryClient();
  const { titleId, descriptionId } = useDialogIds();
  const identity = access.user?.publicId ?? "";
  const [dialog, setDialog] = useState<BranchDialog | null>(null);
  const [deleting, setDeleting] = useState<Branch | null>(null);
  const [applyingZone, setApplyingZone] = useState(false);
  const delegated = useCompanyDelegation() !== null;
  const [failure, setFailure] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const listQuery = companyBranchesQuery(identity);
  const list = useQuery({ ...listQuery, enabled: Boolean(identity) });
  const branchId = dialog?.kind === "view" ? dialog.branch.publicId : "";
  const detailQuery = companyBranchQuery(identity, branchId);
  const detail = useQuery({ ...detailQuery, enabled: Boolean(branchId) });

  const create = access.availability("POST /api/v1/company/branches");
  const update = access.availability("PATCH /api/v1/company/branches/{branchPublicId}");
  const remove = access.availability("DELETE /api/v1/company/branches/{branchPublicId}");

  function clearFeedback() {
    setSuccess(null);
    setFailure(null);
  }

  const mutation = useMutation({
    retry: false,
    mutationFn: runBranchMutation,
    onSuccess: (_, change) => {
      setDialog(null);
      setDeleting(null);
      setSuccess(change.kind === "remove" ? t("branches.deleted") : t("branches.saved"));
    },
    onError: async (error, change) => {
      const outcome = await recover(error);
      if (error instanceof OperationRefusal && error.status === 409) {
        setFailure(change.kind === "remove" ? t("branches.assigned") : t("branches.duplicate"));
        return;
      }
      setFailure(t(`branches.outcome.${outcome.kind}`));
    },
    onSettled: (_, __, change) =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: listQuery.queryKey }),
        ...(change.kind !== "create"
          ? [
              queryClient.invalidateQueries({
                queryKey: companyBranchQuery(identity, change.id).queryKey,
              }),
            ]
          : []),
      ]),
  });

  if (isCompanyBlocked(list.error)) throw list.error;
  if (list.error instanceof OperationRefusal && [403, 404].includes(list.error.status))
    throw list.error;
  if (!access.user) return null;

  function open(next: BranchDialog) {
    clearFeedback();
    setDialog(next);
  }

  function rowActions(branch: Branch) {
    return (
      <div className="flex flex-wrap justify-end gap-2">
        <Button intent="action" size="sm" onClick={() => open({ kind: "view", branch })}>
          {t(update.state === "enabled" ? "branches.edit" : "branches.view")}
        </Button>
        {remove.state !== "hidden" && (
          <Button
            intent="destructive-trigger"
            size="sm"
            disabled={remove.state !== "enabled"}
            onClick={() => {
              clearFeedback();
              setDeleting(branch);
            }}
          >
            {t("branches.delete")}
          </Button>
        )}
      </div>
    );
  }

  const items = list.data?.items ?? [];
  const canEdit = (dialog?.kind === "add" ? create : update).state === "enabled";

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="me-auto text-2xl font-semibold tracking-tight">{t("branches.title")}</h1>
        {update.state !== "hidden" && items.length > 0 ? (
          <div className="flex items-center gap-1.5">
            <Button
              intent="action"
              disabled={update.state !== "enabled" || delegated}
              aria-describedby={delegated ? "branch-zone-locked" : undefined}
              onClick={() => {
                clearFeedback();
                setApplyingZone(true);
              }}
            >
              {t("branches.timeZone.applyAll")}
            </Button>
            <InfoTip label={t("branches.timeZone.applyInfoLabel")}>
              {t("branches.timeZone.applyInfo")}
            </InfoTip>
          </div>
        ) : null}
        {create.state !== "hidden" && (
          <Button
            intent="cta"
            leadingIcon={<Plus aria-hidden="true" size={17} />}
            disabled={create.state !== "enabled"}
            onClick={() => open({ kind: "add" })}
          >
            {t("branches.add")}
          </Button>
        )}
      </header>

      {access.policy && <CompanyAccessNotice {...access.policy} />}
      {delegated ? (
        <p id="branch-zone-locked" className="text-sm text-[var(--color-text-muted)]">
          {t("timeZone.delegateReadOnly")}
        </p>
      ) : null}
      {list.isPending ? (
        <Skeleton className="h-36 w-full" />
      ) : list.isError ? (
        <div role="alert" className="space-y-2">
          <p>{t("state.loadFailed")}</p>
          <Button intent="action" onClick={() => void list.refetch()}>
            {t("state.retry")}
          </Button>
        </div>
      ) : items.length === 0 ? (
        <EmptyState icon={Building2} title={t("branches.empty")} />
      ) : (
        <Card>
          <DataTable
            items={items}
            getRowKey={(branch) => branch.publicId}
            minWidth="520px"
            columns={[
              {
                id: "name",
                header: t("branches.field.name"),
                cell: (branch) => <strong>{branch.name}</strong>,
              },
              { id: "city", header: t("branches.field.city"), cell: (branch) => branch.city },
              {
                id: "country",
                header: t("branches.field.country"),
                cell: (branch) => branch.country,
              },
              {
                id: "timeZone",
                header: t("branches.field.timeZone"),
                cell: (branch) =>
                  branch.timeZone ?? (
                    <span className="text-[var(--color-text-muted)]">
                      {t("branches.timeZone.inherits")}
                    </span>
                  ),
              },
              { id: "actions", header: t("branches.actions"), cell: rowActions, align: "end" },
            ]}
            renderMobileItem={(branch) => (
              <div className="space-y-3 border-b border-[var(--color-border)] p-4 last:border-b-0">
                <div>
                  <p className="font-medium">{branch.name}</p>
                  <p className="text-sm text-[var(--color-text-muted)]">
                    {t("branches.place", branch)}
                  </p>
                </div>
                {rowActions(branch)}
              </div>
            )}
          />
        </Card>
      )}
      {success && (
        <p role="status" className="text-sm">
          {success}
        </p>
      )}

      <Dialog
        open={dialog !== null}
        onClose={() => setDialog(null)}
        titleId={titleId}
        descriptionId={descriptionId}
        dismissible={!mutation.isPending}
      >
        <DialogTitle id={titleId}>
          {dialog?.kind === "add" ? t("branches.add") : dialog?.branch.name}
        </DialogTitle>
        <DialogDescription id={descriptionId}>
          {t(canEdit ? "branches.formDescription" : "branches.description")}
        </DialogDescription>
        {dialog?.kind === "view" && detail.isPending && <Skeleton className="mt-4 h-40 w-full" />}
        {dialog?.kind === "view" && detail.isError && <p role="alert">{t("state.loadFailed")}</p>}
        {dialog?.kind === "view" && detail.data && !canEdit && (
          <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
            <div>
              <dt>{t("branches.field.city")}</dt>
              <dd className="font-medium">{detail.data.city}</dd>
            </div>
            <div>
              <dt>{t("branches.field.country")}</dt>
              <dd className="font-medium">{detail.data.country}</dd>
            </div>
            <div>
              <dt>{t("branches.field.timeZone")}</dt>
              <dd className="font-medium">
                {detail.data.timeZone ?? t("branches.timeZone.inherits")}
              </dd>
            </div>
          </dl>
        )}
        {canEdit && (dialog?.kind === "add" || (dialog?.kind === "view" && detail.data)) && (
          <BranchForm
            key={branchId}
            initial={branchId ? detail.data : undefined}
            busy={mutation.isPending}
            editable={canEdit}
            zoneLocked={delegated}
            onCancel={() => setDialog(null)}
            onSubmit={(draft, patch) => {
              clearFeedback();
              mutation.mutate(
                branchId ? { kind: "update", id: branchId, patch } : { kind: "create", draft },
              );
            }}
          />
        )}
        {dialog && failure && (
          <p role="alert" className="mt-2 text-sm">
            {failure}
          </p>
        )}
      </Dialog>

      <ApplyTimeZoneDialog
        key={String(applyingZone)}
        open={applyingZone}
        branches={items}
        onClose={() => setApplyingZone(false)}
        onApplied={(changed) => {
          setApplyingZone(false);
          setSuccess(t("branches.timeZone.applied", { count: changed }));
          void queryClient.invalidateQueries({ queryKey: listQuery.queryKey });
        }}
      />

      <ConfirmDialog
        open={deleting !== null}
        title={t("branches.delete")}
        description={failure ?? t("branches.confirmDelete", { name: deleting?.name })}
        cancelLabel={t("state.cancel")}
        confirmLabel={t("branches.delete")}
        tone="destructive"
        isLoading={mutation.isPending}
        confirmDisabled={remove.state !== "enabled"}
        onClose={() => setDeleting(null)}
        onConfirm={() => {
          if (deleting && remove.state === "enabled") {
            clearFeedback();
            mutation.mutate({ kind: "remove", id: deleting.publicId });
          }
        }}
      />
    </div>
  );
}
