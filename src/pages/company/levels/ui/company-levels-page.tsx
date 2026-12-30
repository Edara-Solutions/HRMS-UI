import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowDown, ArrowUp, Eye, GripVertical, Layers, Pencil, Plus, Trash2 } from "lucide-react";
import { type KeyboardEvent, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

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
import { companyLevelsQuery } from "@/features/company-level-picker";
import {
  isCompanyBlocked,
  OperationRefusal,
  useCompanyAccess,
  useCompanyMutationRecovery,
} from "@/shared/api";
import { usePreferencesStore } from "@/shared/config";
import { entryName } from "@/shared/i18n";
import { Button } from "@/shared/ui/button";
import { Card } from "@/shared/ui/card";
import { CompanyAccessNotice } from "@/shared/ui/company-access-notice";
import { DataTable } from "@/shared/ui/data-table";
import { Dialog, DialogDescription, DialogTitle, useDialogIds } from "@/shared/ui/dialog";
import { EmptyState } from "@/shared/ui/empty-state";
import { Skeleton } from "@/shared/ui/skeleton";

import { companyLevelQuery, type Level, runLevelMutation } from "../api/company-levels";
import { useLevelOrder } from "../api/use-level-order";
import { type LevelMove, moveLevel } from "../model/level-order";
import { LevelDeleteDialog } from "./level-delete-dialog";
import { levelRowProps } from "./level-rows";
import { useLevelDrag } from "./use-level-drag";
import { type LevelControl, useOrderFocus } from "./use-order-focus";

type LevelDialog = { kind: "add" } | { kind: "view"; level: Level; focusSecondName?: boolean };

export function CompanyLevelsPage() {
  const { t } = useTranslation("organization");
  const locale = usePreferencesStore((state) => state.locale);
  const access = useCompanyAccess();
  const recover = useCompanyMutationRecovery();
  const queryClient = useQueryClient();
  const { titleId, descriptionId } = useDialogIds();
  const identity = access.user?.publicId ?? "";
  const [dialog, setDialog] = useState<LevelDialog | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const heading = useRef<HTMLHeadingElement>(null);
  /** Said on the page itself: a failed move, or a delete someone else did first. */
  const [notice, setNotice] = useState<string | null>(null);
  const listQuery = companyLevelsQuery(identity);
  const list = useQuery({ ...listQuery, enabled: Boolean(identity) });
  const levelId = dialog?.kind === "view" ? dialog.level.publicId : "";
  const detailQuery = companyLevelQuery(identity, levelId);
  const detail = useQuery({ ...detailQuery, enabled: Boolean(levelId) });
  const duplicate = useDuplicateName(list.data?.items, levelId, t("levels.duplicate"));

  const create = access.availability("POST /api/v1/company/levels");
  const update = access.availability("PATCH /api/v1/company/levels/{levelPublicId}");
  const reorder = access.availability("PUT /api/v1/company/levels/{levelPublicId}/position");
  const remove = access.availability("DELETE /api/v1/company/levels/{levelPublicId}");
  const saving = dialog?.kind === "add" ? create : update;
  const editing = useStaysEditable(dialog, saving.state === "enabled");

  const order = useLevelOrder(identity, list.data?.items ?? [], async (error, reread) => {
    const { kind } = await recover(error);
    // The reply was lost or unreadable, so the move may have been saved.
    const unknown = kind === "uncertain" || kind === "contract";
    const message = unknown
      ? reread
        ? "levels.moveUncertain"
        : "levels.moveUncertainUnread"
      : reread
        ? "levels.moveFailed"
        : "levels.moveFailedUnread";
    setAnnouncement("");
    setNotice(t(message));
  });

  function clearFeedback() {
    setSuccess(null);
    setFailure(null);
    setNotice(null);
    duplicate.clear();
  }

  function move(change: LevelMove) {
    clearFeedback();
    const level = order.items.find((item) => item.publicId === change.levelPublicId);
    if (!level) return;
    setAnnouncement(
      t("levels.moved", {
        name: entryName(level, locale),
        position: change.position,
        total: order.items.length,
      }),
    );
    capture();
    order.move(change);
  }

  const items = order.items;
  const orderKey = items.map((level) => level.publicId).join();
  const listRoot = useRef<HTMLDivElement>(null);
  const { preview, start, capture } = useLevelDrag({
    root: listRoot,
    order: orderKey,
    onDrop: move,
  });
  // While a row is carried the numbers preview where it would land.
  const numbered = preview ? moveLevel(items, preview) : items;
  const focusOnReorder = useOrderFocus(orderKey, order.settled && !preview);

  /** A deleted row takes focus with it: the next row, else the one before, else the heading. */
  function focusBeside(levelPublicId: string) {
    const index = order.items.findIndex((level) => level.publicId === levelPublicId);
    const neighbour = order.items[index + 1] ?? order.items[index - 1];
    if (neighbour) focusEditOf(neighbour.publicId);
    else heading.current?.focus();
  }

  const mutation = useMutation({
    retry: false,
    mutationFn: runLevelMutation,
    onSuccess: (saved, change) => {
      // The dialog may reopen before the refetch ends, and its form reads this once.
      if (saved)
        queryClient.setQueryData(companyLevelQuery(identity, saved.publicId).queryKey, saved);
      if (change.kind === "remove") {
        order.drop(change.id);
        focusBeside(change.id);
      }
      if (change.kind === "update" && dialog?.kind === "view" && dialog.focusSecondName)
        focusEditOf(change.id);
      setDialog(null);
      setDeletingId(null);
      setSuccess(change.kind === "remove" ? t("levels.deleted") : t("levels.saved"));
    },
    onError: async (error, change) => {
      const outcome = await recover(error);
      if (change.kind !== "remove" && duplicate.refuse(error, change.draft)) return;
      if (change.kind === "remove" && error instanceof OperationRefusal && error.status === 404) {
        order.drop(change.id);
        focusBeside(change.id);
        setDeletingId(null);
        setNotice(t("levels.alreadyDeleted"));
        return;
      }
      // The refetched count then turns the confirmation into the explanation.
      if (change.kind === "remove" && error instanceof OperationRefusal && error.status === 409) {
        setFailure(t("levels.stillHeld"));
        return;
      }
      setFailure(t(`levels.outcome.${outcome.kind}`));
    },
    onSettled: (_, __, change) =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: listQuery.queryKey }),
        ...(change.kind !== "create"
          ? [
              queryClient.invalidateQueries({
                queryKey: companyLevelQuery(identity, change.id).queryKey,
              }),
            ]
          : []),
      ]),
  });

  const focusEditOf = useEditFocus(mutation.isPending);
  const nameColumns = useEntryNameColumns<Level>(
    update.state === "enabled" ? addSecondName : undefined,
  );

  if (isCompanyBlocked(list.error)) throw list.error;
  if (list.error instanceof OperationRefusal && [403, 404].includes(list.error.status))
    throw list.error;
  if (!access.user) return null;

  function open(next: LevelDialog) {
    clearFeedback();
    setDialog(next);
  }

  function addSecondName(level: Level) {
    open({ kind: "view", level, focusSecondName: true });
  }

  function step(level: Level, position: number, control: LevelControl) {
    if (reorder.state !== "enabled" || position < 1 || position > items.length) return;
    focusOnReorder(level.publicId, control);
    move({ levelPublicId: level.publicId, position });
  }

  function positionCell(level: Level) {
    const position = items.indexOf(level) + 1;
    const name = entryName(level, locale);
    return (
      <span className="inline-flex items-center gap-2" {...levelRowProps(level.publicId)}>
        {reorder.state !== "hidden" && (
          <Button
            intent="toggle"
            iconOnly
            aria-label={t("levels.reorder", { name })}
            title={t("levels.reorderHint")}
            disabled={reorder.state !== "enabled"}
            className="cursor-grab touch-none active:cursor-grabbing"
            data-level={level.publicId}
            data-level-control="handle"
            onPointerDown={(event) => {
              focusOnReorder(level.publicId, "handle");
              start(event, level.publicId);
            }}
            onKeyDown={(event: KeyboardEvent) => {
              if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
              event.preventDefault();
              step(level, position + (event.key === "ArrowUp" ? -1 : 1), "handle");
            }}
          >
            <GripVertical aria-hidden="true" size={15} />
          </Button>
        )}
        {/* As wide as the longest number, so the preview never rewraps the name beside it. */}
        <span className="tabular-nums" style={{ minWidth: `${String(items.length).length}ch` }}>
          {numbered.indexOf(level) + 1}
        </span>
      </span>
    );
  }

  function heldBy(level: Level) {
    return t("levels.heldBy", { count: level.heldBy });
  }

  function moveButton(level: Level, direction: "up" | "down") {
    const position = items.indexOf(level) + 1;
    const up = direction === "up";
    const label = t(up ? "levels.moveUp" : "levels.moveDown", {
      name: entryName(level, locale),
    });
    const Arrow = up ? ArrowUp : ArrowDown;
    return (
      <Button
        intent="toggle"
        iconOnly
        aria-label={label}
        title={label}
        disabled={reorder.state !== "enabled" || position === (up ? 1 : items.length)}
        data-level={level.publicId}
        data-level-control={direction}
        onClick={() => step(level, position + (up ? -1 : 1), direction)}
      >
        <Arrow aria-hidden="true" size={15} />
      </Button>
    );
  }

  function rowActions(level: Level) {
    const name = entryName(level, locale);
    const mayEdit = update.state === "enabled";
    const editLabel = t(mayEdit ? "levels.editNamed" : "levels.viewNamed", { name });
    const EditIcon = mayEdit ? Pencil : Eye;
    return (
      <div className="flex justify-end gap-1">
        {reorder.state !== "hidden" && (
          <>
            {moveButton(level, "up")}
            {moveButton(level, "down")}
          </>
        )}
        <Button
          intent="toggle"
          iconOnly
          aria-label={editLabel}
          title={editLabel}
          {...editButtonProps(level.publicId)}
          onClick={() => open({ kind: "view", level })}
        >
          <EditIcon aria-hidden="true" size={15} />
        </Button>
        {remove.state !== "hidden" && (
          <Button
            intent="destructive-trigger"
            size="iconSm"
            iconOnly
            aria-label={t("levels.deleteNamed", { name })}
            title={t("levels.deleteNamed", { name })}
            disabled={remove.state !== "enabled"}
            onClick={() => {
              clearFeedback();
              setDeletingId(level.publicId);
            }}
          >
            <Trash2 aria-hidden="true" size={15} />
          </Button>
        )}
      </div>
    );
  }

  const deleting = items.find((level) => level.publicId === deletingId) ?? null;

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <h1 ref={heading} tabIndex={-1} className="text-2xl font-semibold tracking-tight">
            {t("levels.title")}
          </h1>
          <p className="max-w-2xl text-sm text-[var(--color-text-muted)]">{t("levels.intro")}</p>
        </div>
        {create.state !== "hidden" && (
          <Button
            intent="cta"
            leadingIcon={<Plus aria-hidden="true" size={17} />}
            disabled={create.state !== "enabled"}
            onClick={() => open({ kind: "add" })}
          >
            {t("levels.add")}
          </Button>
        )}
      </header>

      {access.policy && <CompanyAccessNotice {...access.policy} />}
      {notice && (
        <p role="alert" className="text-sm text-[var(--color-danger)]">
          {notice}
        </p>
      )}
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
        <EmptyState icon={Layers} title={t("levels.empty")} />
      ) : (
        <div ref={listRoot} className="space-y-2">
          <p className="text-xs text-[var(--color-text-muted)]">{t("levels.hint")}</p>
          <Card>
            <DataTable
              items={[...items]}
              getRowKey={(level) => level.publicId}
              minWidth="720px"
              columns={[
                {
                  id: "position",
                  header: t("levels.number"),
                  cell: positionCell,
                },
                ...nameColumns,
                { id: "held-by", header: t("levels.heldByColumn"), cell: heldBy },
                { id: "actions", header: t("levels.actions"), cell: rowActions, align: "end" },
              ]}
              renderMobileItem={(level) => (
                <div
                  data-level-card
                  className="space-y-2 border-b border-[var(--color-border)] p-4 last:border-b-0"
                >
                  <div className="flex items-start gap-3">
                    {positionCell(level)}
                    <EntryNameStack
                      entry={level}
                      onAdd={update.state === "enabled" ? () => addSecondName(level) : undefined}
                    />
                  </div>
                  <p className="text-sm text-[var(--color-text-muted)]">
                    {t("levels.heldByLine", { value: heldBy(level) })}
                  </p>
                  {rowActions(level)}
                </div>
              )}
            />
          </Card>
        </div>
      )}
      <p aria-live="polite" className="sr-only">
        {announcement}
      </p>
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
          {dialog?.kind === "add" ? t("levels.add") : dialog && entryName(dialog.level, locale)}
        </DialogTitle>
        <DialogDescription id={descriptionId}>
          {t(editing ? "levels.formDescription" : "levels.description")}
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
            idPrefix="level"
            label={t("levels.field.name")}
            requiredMessage={t("levels.error.required")}
            saveLabel={t("levels.save")}
            key={levelId}
            initial={levelId ? detail.data : undefined}
            busy={mutation.isPending}
            saveDisabled={saving.state !== "enabled"}
            refusal={duplicate.refusal}
            focusSecondName={dialog.kind === "view" && dialog.focusSecondName}
            onCancel={() => setDialog(null)}
            onSubmit={(draft, patch) => {
              clearFeedback();
              mutation.mutate(
                levelId ? { kind: "update", id: levelId, patch, draft } : { kind: "create", draft },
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

      <LevelDeleteDialog
        level={deleting}
        busy={mutation.isPending}
        disabled={remove.state !== "enabled"}
        failure={failure}
        onClose={() => setDeletingId(null)}
        onConfirm={(level) => {
          if (remove.state !== "enabled") return;
          clearFeedback();
          mutation.mutate({ kind: "remove", id: level.publicId });
        }}
      />
    </div>
  );
}
