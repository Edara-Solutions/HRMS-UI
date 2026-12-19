import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";

import { useCompanyAccess } from "@/shared/api";
import { CatalogSelect, type HeldEntry } from "@/shared/ui/catalog-select";

import { companyDepartmentsQuery } from "../api/company-departments";

interface CompanyDepartmentPickerProps {
  id: string;
  value: string | null;
  onChange: (departmentPublicId: string | null) => void;
  /** The department the employee holds now, so a deleted one still shows by name. */
  held?: HeldEntry | null;
  /** A translated message shown on the field when it needs the user's attention. */
  error?: string;
  disabled?: boolean;
}

/** Picks an active department or none. A held deleted department shows by name with a Deleted badge. */
export function CompanyDepartmentPicker({
  id,
  value,
  onChange,
  held,
  error,
  disabled,
}: CompanyDepartmentPickerProps) {
  const { t } = useTranslation("organization");
  const access = useCompanyAccess();
  const enabled = access.availability("GET /api/v1/company/departments").state === "enabled";
  const departments = useQuery({
    ...companyDepartmentsQuery(access.user?.publicId ?? ""),
    enabled,
  });
  if (!enabled) return null;

  return (
    <CatalogSelect
      id={id}
      value={value}
      onChange={onChange}
      options={departments.data?.items.map((entry) => ({
        value: entry.publicId,
        label: entry.name,
      }))}
      failed={departments.isError}
      held={held}
      error={error}
      disabled={disabled}
      text={{
        label: t("departments.field.department"),
        none: t("departments.unassigned"),
        loading: t("state.loading"),
        unavailable: t("departments.unavailable"),
        deleted: t("catalog.deleted"),
        change: t("departments.change"),
        selectActive: t("departments.selectActive"),
      }}
    />
  );
}
