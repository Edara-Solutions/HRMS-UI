import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Network, Plus } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { companyDepartmentsQuery } from "@/features/company-department-picker";
import {
  editButtonProps,
  EntryNameForm,
  EntryNameStack,
  SaveClosed,
  useDuplicateName,
  useEditFocus,
  useEntryNameColumns,
  useStaysEditable,
} from "@/features/company-entry-names";
import {
  isCompanyBlocked,
  OperationRefusal,
  useCompanyAccess,
  useCompanyMutationRecovery,
} from "@/shared/api";
import { usePreferencesStore } from "@/shared/config";
import { entryName, sortByEntryName } from "@/shared/i18n";
import { Button } from "@/shared/ui/button";
import { Card } from "@/shared/ui/card";
import { CompanyAccessNotice } from "@/shared/ui/company-access-notice";
import { ConfirmDialog } from "@/shared/ui/confirm-dialog";
import { DataTable } from "@/shared/ui/data-table";
import { Dialog, DialogDescription, DialogTitle, useDialogIds } from "@/shared/ui/dialog";
import { EmptyState } from "@/shared/ui/empty-state";
import { Skeleton } from "@/shared/ui/skeleton";

import {
  companyDepartmentQuery,
  type Department,
  runDepartmentMutation,
} from "../api/company-departments";

type DepartmentDialog =
  { kind: "add" } | { kind: "view"; department: Department; focusSecondName?: boolean };

export function CompanyDepartmentsPage() {
  const { t } = useTranslation("organization");
  const locale = usePreferencesStore((state) => state.locale);
  const access = useCompanyAccess();
  const recover = useCompanyMutationRecovery();
  const queryClient = useQueryClient();
  const { titleId, descriptionId } = useDialogIds();
  const identity = access.user?.publicId ?? "";
  const [dialog, setDialog] = useState<DepartmentDialog | null>(null);
  const [deleting, setDeleting] = useState<Department | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const listQuery = companyDepartmentsQuery(identity);
  const list = useQuery({ ...listQuery, enabled: Boolean(identity) });
  const departmentId = dialog?.kind === "view" ? dialog.department.publicId : "";
  const detailQuery = companyDepartmentQuery(identity, departmentId);
  const detail = useQuery({ ...detailQuery, enabled: Boolean(departmentId) });
  const duplicate = useDuplicateName(list.data?.items, departmentId, t("departments.duplicate"));

  const create = access.availability("POST /api/v1/company/departments");
  const update = access.availability("PATCH /api/v1/company/departments/{departmentPublicId}");
  const remove = access.availability("DELETE /api/v1/company/departments/{departmentPublicId}");
  const saving = dialog?.kind === "add" ? create : update;
  const editing = useStaysEditable(dialog, saving.state === "enabled");

  function clearFeedback() {
    setSuccess(null);
    setFailure(null);
    duplicate.clear();
  }

  const mutation = useMutation({
    retry: false,
    mutationFn: runDepartmentMutation,
    onSuccess: (saved, change) => {
      // The dialog may reopen before the refetch ends, and its form reads this once.
      if (saved)
        queryClient.setQueryData(companyDepartmentQuery(identity, saved.publicId).queryKey, saved);
      if (change.kind === "update" && dialog?.kind === "view" && dialog.focusSecondName)
        focusEditOf(change.id);
      setDialog(null);
      setDeleting(null);
      setSuccess(change.kind === "remove" ? t("departments.deleted") : t("departments.saved"));
    },
    onError: async (error, change) => {
      const outcome = await recover(error);
      if (change.kind !== "remove" && duplicate.refuse(error, change.draft)) return;
      if (change.kind === "remove" && error instanceof OperationRefusal && error.status === 409) {
        setFailure(t("departments.assigned"));
        return;
      }
      setFailure(t(`departments.outcome.${outcome.kind}`));
    },
    onSettled: (_, __, change) =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: listQuery.queryKey }),
        ...(change.kind !== "create"
          ? [
              queryClient.invalidateQueries({
                queryKey: companyDepartmentQuery(identity, change.id).queryKey,
              }),
            ]
          : []),
      ]),
  });

  const focusEditOf = useEditFocus(mutation.isPending);
  const nameColumns = useEntryNameColumns<Department>(
    update.state === "enabled" ? addSecondName : undefined,
  );

  if (isCompanyBlocked(list.error)) throw list.error;
  if (list.error instanceof OperationRefusal && [403, 404].includes(list.error.status))
    throw list.error;
  if (!access.user) return null;

  function open(next: DepartmentDialog) {
    clearFeedback();
    setDialog(next);
  }

  function addSecondName(department: Department) {
    open({ kind: "view", department, focusSecondName: true });
  }

  function rowActions(department: Department) {
    return (
      <div className="flex flex-wrap justify-end gap-2">
        <Button
          intent="action"
          size="sm"
          {...editButtonProps(department.publicId)}
          onClick={() => open({ kind: "view", department })}
        >
          {t(update.state === "enabled" ? "departments.edit" : "departments.view")}
        </Button>
        {remove.state !== "hidden" && (
          <Button
            intent="destructive-trigger"
            size="sm"
            disabled={remove.state !== "enabled"}
            onClick={() => {
              clearFeedback();
              setDeleting(department);
            }}
          >
            {t("departments.delete")}
          </Button>
        )}
      </div>
    );
  }

  const items = sortByEntryName(list.data?.items ?? [], locale);

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">{t("departments.title")}</h1>
        {create.state !== "hidden" && (
          <Button
            intent="cta"
            leadingIcon={<Plus aria-hidden="true" size={17} />}
            disabled={create.state !== "enabled"}
            onClick={() => open({ kind: "add" })}
          >
            {t("departments.add")}
          </Button>
        )}
      </header>

      {access.policy && <CompanyAccessNotice {...access.policy} />}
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
        <EmptyState icon={Network} title={t("departments.empty")} />
      ) : (
        <Card>
          <DataTable
            items={items}
            getRowKey={(department) => department.publicId}
            minWidth="560px"
            columns={[
              ...nameColumns,
              { id: "actions", header: t("departments.actions"), cell: rowActions, align: "end" },
            ]}
            renderMobileItem={(department) => (
              <div className="space-y-3 border-b border-[var(--color-border)] p-4 last:border-b-0">
                <EntryNameStack
                  entry={department}
                  onAdd={update.state === "enabled" ? () => addSecondName(department) : undefined}
                />
                {rowActions(department)}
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
          {dialog?.kind === "add"
            ? t("departments.add")
            : dialog && entryName(dialog.department, locale)}
        </DialogTitle>
        <DialogDescription id={descriptionId}>
          {t(editing ? "departments.formDescription" : "departments.description")}
        </DialogDescription>
        {dialog?.kind === "view" && detail.isPending && <Skeleton className="mt-4 h-40 w-full" />}
        {dialog?.kind === "view" && detail.isError && <p role="alert">{t("state.loadFailed")}</p>}
        {dialog?.kind === "view" && detail.data && !editing && (
          <div className="mt-4">
            <EntryNameStack entry={detail.data} />
          </div>
        )}
        {editing && (dialog?.kind === "add" || (dialog?.kind === "view" && detail.data)) && (
          <EntryNameForm
            idPrefix="department"
            label={t("departments.field.name")}
            requiredMessage={t("departments.error.required")}
            saveLabel={t("departments.save")}
            key={departmentId}
            initial={departmentId ? detail.data : undefined}
            busy={mutation.isPending}
            saveDisabled={saving.state !== "enabled"}
            refusal={duplicate.refusal}
            focusSecondName={dialog.kind === "view" && dialog.focusSecondName}
            onCancel={() => setDialog(null)}
            onSubmit={(draft, patch) => {
              clearFeedback();
              mutation.mutate(
                departmentId
                  ? { kind: "update", id: departmentId, patch, draft }
                  : { kind: "create", draft },
              );
            }}
          />
        )}
        {editing && <SaveClosed availability={saving} />}
        {dialog && failure && (
          <p role="alert" className="mt-2 text-sm">
            {failure}
          </p>
        )}
      </Dialog>

      <ConfirmDialog
        open={deleting !== null}
        title={t("departments.delete")}
        description={
          failure ??
          t("departments.confirmDelete", { name: deleting && entryName(deleting, locale) })
        }
        cancelLabel={t("state.cancel")}
        confirmLabel={t("departments.delete")}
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
