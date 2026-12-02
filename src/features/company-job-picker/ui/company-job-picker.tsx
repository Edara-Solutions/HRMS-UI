import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import type { z } from "zod";
import { type companyPeopleOperations, useCompanyAccess } from "@/shared/api";
import { Badge } from "@/shared/ui/badge";
import { EnumSelect } from "@/shared/ui/enum-select";
import { Label } from "@/shared/ui/label";
import { companyJobsQuery } from "../api/company-jobs";

/** The Job an employee holds, as the user response embeds it; a deleted Job keeps its name. */
export type HeldJob = NonNullable<
  z.output<(typeof companyPeopleOperations.user)["responses"]["200"]>["job"]
>;

interface CompanyJobPickerProps {
  id: string;
  value: string | null;
  onChange: (jobPublicId: string | null) => void;
  /** The Job the employee holds now, so a deleted one still shows its name. */
  held?: HeldJob | null;
  /** A translated message shown on the field when it needs the user's attention. */
  error?: string;
  disabled?: boolean;
}

const UNASSIGNED = "unassigned";

/** Picks an active Job or No job. A held deleted Job shows by name with a Deleted badge. */
export function CompanyJobPicker({
  id,
  value,
  onChange,
  held,
  error,
  disabled,
}: CompanyJobPickerProps) {
  const { t } = useTranslation("organization");
  const access = useCompanyAccess();
  const enabled = access.availability("GET /api/v1/company/jobs").state === "enabled";
  const jobs = useQuery({ ...companyJobsQuery(access.user?.publicId ?? ""), enabled });
  if (!enabled) return null;

  const holdsDeleted = held?.deleted === true && value === held.publicId;
  const errorId = `${id}-error`;
  const heldId = `${id}-held`;
  const options = [
    { value: UNASSIGNED, label: t("jobs.unassigned") },
    ...(jobs.data?.items.map((job) => ({ value: job.publicId, label: job.name })) ?? []),
  ];
  // A held deleted Job only asks for a choice when the form says one is needed.
  let placeholder = "state.loading";
  if (jobs.isError) placeholder = "jobs.unavailable";
  else if (jobs.data && holdsDeleted) placeholder = error ? "jobs.selectActive" : "jobs.change";
  const describedBy = [holdsDeleted ? heldId : null, error ? errorId : null]
    .filter((part) => part !== null)
    .join(" ");

  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{t("jobs.field.job")}</Label>
      {holdsDeleted && (
        <p id={heldId} className="flex min-w-0 flex-wrap items-center gap-2 text-sm">
          <span className="break-words">{held.name}</span>
          <Badge>{t("jobs.deletedBadge")}</Badge>
        </p>
      )}
      <EnumSelect
        id={id}
        value={jobs.data && !holdsDeleted ? (value ?? UNASSIGNED) : undefined}
        placeholder={t(placeholder)}
        options={options}
        disabled={disabled || !jobs.data}
        aria-describedby={describedBy || undefined}
        onValueChange={(next) => onChange(next === UNASSIGNED ? null : next)}
      />
      {error && (
        <p id={errorId} className="text-xs text-[var(--color-danger)]">
          {error}
        </p>
      )}
    </div>
  );
}
