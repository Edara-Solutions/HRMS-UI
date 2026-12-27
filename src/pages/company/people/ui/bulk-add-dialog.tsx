import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useId, useState } from "react";
import { useTranslation } from "react-i18next";

import { CompanyJobPicker } from "@/features/company-job-picker";
import { CompanyLevelPicker, companyLevelsQuery } from "@/features/company-level-picker";
import { useCompanyAccess, useCompanyMutationRecovery } from "@/shared/api";
import { todayCalendarDate } from "@/shared/lib/format-date";
import { Button } from "@/shared/ui/button";
import { Dialog, DialogDescription, DialogTitle, useDialogIds } from "@/shared/ui/dialog";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";
import { Textarea } from "@/shared/ui/textarea";

import { createPeople, rosterRoot } from "../api/people";
import { type BulkSummary, parseBulkRows, summarizeBulk } from "../model/roster";
import { BulkSummaryNotice } from "./bulk-summary-notice";

const maximumRows = 100;

interface BulkAddDialogProps {
  open: boolean;
  onClose: () => void;
}

export function BulkAddDialog({ open, onClose }: BulkAddDialogProps) {
  const { t } = useTranslation("people");
  const { titleId, descriptionId } = useDialogIds();
  const inputId = useId();
  const access = useCompanyAccess();
  const recover = useCompanyMutationRecovery();
  const queryClient = useQueryClient();
  const userPublicId = access.user?.publicId ?? "";
  const [text, setText] = useState("");
  const [levelPublicId, setLevelPublicId] = useState<string | null>(null);
  const [jobPublicId, setJobPublicId] = useState<string | null>(null);
  // Bulk-added people join with no Branch, so their "today" is the Company's.
  const companyToday = () => todayCalendarDate(access.user?.companyTimeZone);
  const [hireDate, setHireDate] = useState(companyToday);
  const [problem, setProblem] = useState<string | null>(null);
  const [result, setResult] = useState<{ summary: BulkSummary; labels: string[] } | null>(null);
  const create = useMutation({
    retry: false,
    mutationFn: createPeople,
    onSettled: () =>
      Promise.all(
        [rosterRoot(userPublicId), companyLevelsQuery(userPublicId).queryKey].map((queryKey) =>
          queryClient.invalidateQueries({ queryKey }),
        ),
      ),
  });

  function close() {
    setText("");
    setLevelPublicId(null);
    setJobPublicId(null);
    setHireDate(companyToday());
    setProblem(null);
    setResult(null);
    onClose();
  }

  async function submit() {
    setProblem(null);
    setResult(null);
    if (hireDate === "") {
      setProblem(t("bulkAdd.hireDateRequired"));
      return;
    }
    const parsed = parseBulkRows(text, hireDate);
    if (parsed.invalidLines.length > 0) {
      setProblem(t("bulkAdd.invalidLines", { lines: parsed.invalidLines.join(", ") }));
      return;
    }
    if (parsed.rows.length === 0 || parsed.rows.length > maximumRows) {
      setProblem(t("bulkAdd.rowCount", { maximum: maximumRows }));
      return;
    }
    try {
      const shared = {
        ...(levelPublicId && { levelPublicId }),
        ...(jobPublicId && { jobPublicId }),
      };
      const outcome = await create.mutateAsync(parsed.rows.map((row) => ({ ...row, ...shared })));
      setResult({
        summary: summarizeBulk(outcome, parsed.rows.length),
        labels: parsed.rows.map((row) => `${row.firstName} ${row.lastName}`),
      });
      setText("");
    } catch (error) {
      const outcome = await recover(error);
      setProblem(t(`outcome.${outcome.kind}`));
    }
  }

  return (
    <Dialog
      open={open}
      onClose={close}
      dismissible={!create.isPending}
      titleId={titleId}
      descriptionId={descriptionId}
    >
      <DialogTitle id={titleId}>{t("bulkAdd.title")}</DialogTitle>
      <DialogDescription id={descriptionId}>{t("bulkAdd.description")}</DialogDescription>
      <div className="mt-4 space-y-3">
        {result ? (
          <BulkSummaryNotice
            action="create"
            summary={result.summary}
            labels={result.labels}
            onDismiss={close}
          />
        ) : (
          <>
            <div className="space-y-1.5">
              <Label htmlFor={inputId}>{t("bulkAdd.label")}</Label>
              <Textarea
                id={inputId}
                dir="ltr"
                rows={8}
                value={text}
                placeholder="Sara, Ahmed, sara@example.com"
                disabled={create.isPending}
                onChange={(event) => setText(event.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor={`${inputId}-hire-date`}>{t("field.hireDate")}</Label>
              <Input
                id={`${inputId}-hire-date`}
                type="date"
                className="w-44"
                value={hireDate}
                aria-describedby={`${inputId}-hire-date-hint`}
                disabled={create.isPending}
                onChange={(event) => setHireDate(event.target.value)}
              />
              <p
                id={`${inputId}-hire-date-hint`}
                className="text-xs text-[var(--color-text-muted)]"
              >
                {t("bulkAdd.hireDateHint")}
              </p>
            </div>
            <CompanyLevelPicker
              id={`${inputId}-level`}
              value={levelPublicId}
              onChange={setLevelPublicId}
              disabled={create.isPending}
              hint={t("bulkAdd.levelHint")}
            />
            <CompanyJobPicker
              id={`${inputId}-job`}
              value={jobPublicId}
              onChange={setJobPublicId}
              disabled={create.isPending}
              hint={t("bulkAdd.jobHint")}
            />
            {problem && (
              <p role="alert" className="text-sm">
                {problem}
              </p>
            )}
            <div className="flex flex-wrap justify-end gap-2">
              <Button intent="dismissive" onClick={close} disabled={create.isPending}>
                {t("state.cancel")}
              </Button>
              <Button
                intent="cta"
                isLoading={create.isPending}
                disabled={create.isPending}
                onClick={() => void submit()}
              >
                {t("bulkAdd.submit")}
              </Button>
            </div>
          </>
        )}
      </div>
    </Dialog>
  );
}
