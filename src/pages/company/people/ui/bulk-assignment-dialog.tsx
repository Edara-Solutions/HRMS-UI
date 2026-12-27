import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { companyBranchesQuery } from "@/features/company-branch-picker";
import { companyDepartmentsQuery } from "@/features/company-department-picker";
import { companyJobsQuery } from "@/features/company-job-picker";
import { companyLevelsQuery } from "@/features/company-level-picker";
import { useCompanyAccess, useCompanyMutationRecovery } from "@/shared/api";
import { usePreferencesStore } from "@/shared/config";
import { entryName, sortByEntryName } from "@/shared/i18n";
import { todayCalendarDate } from "@/shared/lib/format-date";
import { Button } from "@/shared/ui/button";
import { Dialog, DialogDescription, DialogTitle, useDialogIds } from "@/shared/ui/dialog";
import { EnumSelect } from "@/shared/ui/enum-select";
import { InfoTip } from "@/shared/ui/info-tip";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";

import { changePeopleAssignment, rosterRoot } from "../api/people";
import {
  type AssignmentChange,
  assignmentChangeItems,
  type BulkSummary,
  type Person,
  summarizeBulk,
} from "../model/roster";

const KEEP = "keep";
const NONE = "none";

type Catalog = "branch" | "department" | "level" | "job";
type Choice = string;

interface BulkAssignmentDialogProps {
  open: boolean;
  targets: readonly Person[];
  onClose: () => void;
  onDone: (result: BulkSummary, targets: readonly Person[]) => void;
}

const toField = (choice: Choice): string | null | undefined =>
  choice === KEEP ? undefined : choice === NONE ? null : choice;

/**
 * Moves everyone chosen to the same Branch, Department, Level or Job in one change, effective the same day.
 * Each person is checked against today on their own clock, so the date may suit some and not others;
 * the summary names who was refused.
 */
export function BulkAssignmentDialog({
  open,
  targets,
  onClose,
  onDone,
}: BulkAssignmentDialogProps) {
  const { t } = useTranslation("people");
  const { t: tOrganization } = useTranslation("organization");
  const { titleId, descriptionId } = useDialogIds();
  const locale = usePreferencesStore((state) => state.locale);
  const access = useCompanyAccess();
  const recover = useCompanyMutationRecovery();
  const queryClient = useQueryClient();
  const userPublicId = access.user?.publicId ?? "";
  const readsLevels = access.availability("GET /api/v1/company/levels").state === "enabled";
  const catalogs = {
    branch: useQuery({ ...companyBranchesQuery(userPublicId), enabled: open }),
    department: useQuery({ ...companyDepartmentsQuery(userPublicId), enabled: open }),
    level: useQuery({
      ...companyLevelsQuery(userPublicId),
      enabled: open && readsLevels,
    }),
    job: useQuery({ ...companyJobsQuery(userPublicId), enabled: open }),
  };
  const [choices, setChoices] = useState<Record<Catalog, Choice>>({
    branch: KEEP,
    department: KEEP,
    level: KEEP,
    job: KEEP,
  });
  const [effectiveDate, setEffectiveDate] = useState("");
  const [failure, setFailure] = useState<string | null>(null);
  const change = useMutation({
    retry: false,
    mutationFn: (body: AssignmentChange) =>
      changePeopleAssignment(assignmentChangeItems(targets, body)),
    onSettled: () =>
      Promise.all(
        [rosterRoot(userPublicId), companyLevelsQuery(userPublicId).queryKey].map((queryKey) =>
          queryClient.invalidateQueries({ queryKey }),
        ),
      ),
  });
  const nothingChosen = Object.values(choices).every((choice) => choice === KEEP);

  function close() {
    setChoices({ branch: KEEP, department: KEEP, level: KEEP, job: KEEP });
    setEffectiveDate("");
    setFailure(null);
    onClose();
  }

  async function submit() {
    setFailure(null);
    try {
      const result = await change.mutateAsync({
        branchPublicId: toField(choices.branch),
        departmentPublicId: toField(choices.department),
        levelPublicId: toField(choices.level),
        jobPublicId: toField(choices.job),
        effectiveDate,
      });
      onDone(summarizeBulk(result, targets.length), targets);
      close();
    } catch (error) {
      const outcome = await recover(error);
      setFailure(t(`outcome.${outcome.kind}`));
    }
  }

  const catalogLabels: Record<Catalog, string> = {
    branch: tOrganization("branches.field.branch"),
    department: tOrganization("departments.field.department"),
    level: tOrganization("levels.field.level"),
    job: tOrganization("jobs.field.job"),
  };
  const fields = (["branch", "department", "level", "job"] as const).filter(
    (catalog) => catalog !== "level" || readsLevels,
  );
  // Levels keep the order the Company ranks them in; the other catalogs read by name.
  const entriesOf = (catalog: Catalog) => {
    const items = catalogs[catalog].data?.items ?? [];
    return catalog === "level" ? items : sortByEntryName(items, locale);
  };

  return (
    <Dialog
      open={open}
      onClose={close}
      dismissible={!change.isPending}
      titleId={titleId}
      descriptionId={descriptionId}
      className="max-w-lg"
    >
      <DialogTitle id={titleId}>{t("bulkAssignment.title", { count: targets.length })}</DialogTitle>
      <DialogDescription id={descriptionId}>{t("bulkAssignment.description")}</DialogDescription>
      <form
        noValidate
        className="mt-4 space-y-4"
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        {fields.map((catalog) => (
          <div key={catalog} className="space-y-1.5">
            <Label htmlFor={`bulk-assignment-${catalog}`}>{catalogLabels[catalog]}</Label>
            <EnumSelect
              id={`bulk-assignment-${catalog}`}
              value={choices[catalog]}
              disabled={change.isPending || !catalogs[catalog].data}
              options={[
                { value: KEEP, label: t("bulkAssignment.keep") },
                { value: NONE, label: t("bulkAssignment.clear") },
                ...entriesOf(catalog).map((entry) => ({
                  value: entry.publicId,
                  label: entryName(entry, locale),
                })),
              ]}
              onValueChange={(value) => setChoices((current) => ({ ...current, [catalog]: value }))}
            />
            {catalog === "level" && catalogs.level.isError && (
              <p role="alert" className="text-xs text-[var(--color-danger)]">
                {tOrganization("levels.unavailable")}
              </p>
            )}
          </div>
        ))}
        <div className="space-y-1.5">
          <div className="flex items-center gap-1.5">
            <Label htmlFor="bulk-assignment-date">{t("field.assignmentEffectiveDate")}</Label>
            <InfoTip label={t("assignments.effectiveHelpLabel")}>
              {t("bulkAssignment.effectiveHelp")}
            </InfoTip>
          </div>
          <Input
            id="bulk-assignment-date"
            type="date"
            dir="ltr"
            value={effectiveDate}
            max={todayCalendarDate(access.user?.companyTimeZone)}
            disabled={change.isPending}
            aria-describedby="bulk-assignment-date-hint"
            onChange={(event) => setEffectiveDate(event.target.value)}
          />
          <p id="bulk-assignment-date-hint" className="text-xs text-[var(--color-text-muted)]">
            {t("bulkAssignment.effectiveHint")}
          </p>
        </div>
        {failure && (
          <p role="alert" className="text-sm text-[var(--color-danger)]">
            {failure}
          </p>
        )}
        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" intent="utility" disabled={change.isPending} onClick={close}>
            {t("state.cancel")}
          </Button>
          <Button type="submit" intent="cta" isLoading={change.isPending} disabled={nothingChosen}>
            {t("bulkAssignment.submit")}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
