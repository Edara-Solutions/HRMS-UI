import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";

import { useCompanyAccess } from "@/shared/api";
import { CatalogSelect, type HeldEntry } from "@/shared/ui/catalog-select";

import { companyBranchesQuery } from "../api/company-branches";

interface CompanyBranchPickerProps {
  id: string;
  value: string | null;
  onChange: (branchPublicId: string | null) => void;
  /** The branch the employee holds now, so a deleted one still shows by name. */
  held?: HeldEntry | null;
  /** A translated message shown on the field when it needs the user's attention. */
  error?: string;
  disabled?: boolean;
}

/** Picks an active branch or none. A held deleted branch shows by name with a Deleted badge. */
export function CompanyBranchPicker({
  id,
  value,
  onChange,
  held,
  error,
  disabled,
}: CompanyBranchPickerProps) {
  const { t } = useTranslation("organization");
  const access = useCompanyAccess();
  const enabled = access.availability("GET /api/v1/company/branches").state === "enabled";
  const branches = useQuery({ ...companyBranchesQuery(access.user?.publicId ?? ""), enabled });
  if (!enabled) return null;

  return (
    <CatalogSelect
      id={id}
      value={value}
      onChange={onChange}
      options={branches.data?.items.map((entry) => ({
        value: entry.publicId,
        label: t("branches.pickerOption", entry),
      }))}
      failed={branches.isError}
      held={held}
      error={error}
      disabled={disabled}
      text={{
        label: t("branches.field.branch"),
        none: t("branches.unassigned"),
        loading: t("state.loading"),
        unavailable: t("branches.unavailable"),
        deleted: t("catalog.deleted"),
        change: t("branches.change"),
        selectActive: t("branches.selectActive"),
      }}
    />
  );
}
