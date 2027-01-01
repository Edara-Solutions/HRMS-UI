import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";

import { ClashExplanation, Problem } from "@/features/company-shifts";
import { OperationRefusal, useCompanyAccess, useRecordRefusal } from "@/shared/api";
import { Button } from "@/shared/ui/button";
import { PreviewFailed } from "@/widgets/schedule-day";

import { cancellationPreviewQuery } from "../api/history";
import { isUnconfirmed, type ScheduledPerson } from "../model/assignment";
import type { PastAssignment } from "../model/history";
import { PeriodsEffect } from "./correction-effect";
import { type FailedChange, isConflict } from "./correction-form";

interface CancelPlanProps {
  person: ScheduledPerson;
  record: PastAssignment;
  onConfirm: () => void;
  onClose: () => void;
  saving: boolean;
  failed: FailedChange | null;
}

/** What cancelling a planned Shift would do; it is offered only once the server has said so. */
export function CancelPlan({
  person,
  record,
  onConfirm,
  onClose,
  saving,
  failed,
}: CancelPlanProps) {
  const { t } = useTranslation("shift-assignments");
  const identity = useCompanyAccess().user?.publicId ?? "";
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);
  const preview = useQuery(cancellationPreviewQuery(identity, person.publicId, record.publicId));
  useRecordRefusal(preview.error);
  const saveError =
    failed?.change.kind === "cancel" && failed.change.assignmentPublicId === record.publicId
      ? failed.error
      : null;
  // After a conflict the fresh preview decides.
  const conflicted = isConflict(saveError);
  const error =
    saveError !== null && !conflicted ? saveError : preview.isFetching ? null : preview.error;
  const refusal = error instanceof OperationRefusal ? error : null;

  function effect() {
    if (refusal) return null;
    if (preview.isFetching || preview.isPending)
      return <p className="text-[var(--color-text-muted)]">{t("panel.checking")}</p>;
    if (preview.isError)
      return <PreviewFailed error={preview.error} onRetry={() => void preview.refetch()} />;
    return <PeriodsEffect name={person.name} {...preview.data} />;
  }

  return (
    <div className="space-y-2 rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface-2)] p-3 text-[13px]">
      <h3 ref={heading} tabIndex={-1} className="font-semibold outline-none">
        {t("cancel.title")}
      </h3>
      <section aria-label={t("correct.effect")} aria-live="polite" className="space-y-1.5">
        {effect()}
      </section>
      {refusal &&
        (refusal.clashes ? (
          <ClashExplanation
            name={person.name}
            clashes={refusal.clashes}
            wayOn={t("cancel.wayOn")}
          />
        ) : (
          <Problem>{t("cancel.refused")}</Problem>
        ))}
      {conflicted && !refusal && <Problem>{t("refusal.conflict")}</Problem>}
      {saveError !== null && !conflicted && !refusal && (
        <Problem>{t(isUnconfirmed(saveError) ? "panel.unconfirmed" : "panel.saveFailed")}</Problem>
      )}
      <div className="flex flex-wrap gap-2">
        <Button
          intent="destructive"
          size="sm"
          isLoading={saving}
          disabled={saving || !preview.isSuccess || preview.isFetching || refusal !== null}
          onClick={onConfirm}
        >
          {t("cancel.confirm")}
        </Button>
        <Button intent="dismissive" size="sm" disabled={saving} onClick={onClose}>
          {t("cancel.keep")}
        </Button>
      </div>
    </div>
  );
}
