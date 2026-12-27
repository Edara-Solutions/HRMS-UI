import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";

import { useCompanyAccess } from "@/shared/api";
import { usePreferencesStore } from "@/shared/config";
import { entryName, type EntryNames, sortByEntryName } from "@/shared/i18n";
import { CatalogSelect, type HeldEntry } from "@/shared/ui/catalog-select";

import { companyJobsQuery } from "../api/company-jobs";

interface CompanyJobPickerProps {
  id: string;
  value: string | null;
  onChange: (jobPublicId: string | null) => void;
  /** The job the employee holds now, so a deleted one still shows by name. */
  held?: (HeldEntry & EntryNames) | null;
  /** A translated message shown on the field when it needs the user's attention. */
  error?: string;
  disabled?: boolean;
  hint?: string;
}

/** Picks an active job or none. A held deleted job shows by name with a Deleted badge. */
export function CompanyJobPicker({
  id,
  value,
  onChange,
  held,
  error,
  disabled,
  hint,
}: CompanyJobPickerProps) {
  const { t } = useTranslation("organization");
  const locale = usePreferencesStore((state) => state.locale);
  const access = useCompanyAccess();
  const enabled = access.availability("GET /api/v1/company/jobs").state === "enabled";
  const jobs = useQuery({ ...companyJobsQuery(access.user?.publicId ?? ""), enabled });
  return (
    <CatalogSelect
      id={id}
      value={value}
      onChange={onChange}
      readable={enabled}
      options={
        jobs.data &&
        sortByEntryName(jobs.data.items, locale).map((entry) => ({
          value: entry.publicId,
          label: entryName(entry, locale),
        }))
      }
      failed={jobs.isError}
      held={held && { ...held, name: entryName(held, locale) }}
      error={error}
      disabled={disabled}
      hint={hint}
      text={{
        label: t("jobs.field.job"),
        none: t("jobs.unassigned"),
        loading: t("state.loading"),
        unavailable: t("jobs.unavailable"),
        deleted: t("catalog.deleted"),
        change: t("jobs.change"),
        selectActive: t("jobs.selectActive"),
      }}
    />
  );
}
