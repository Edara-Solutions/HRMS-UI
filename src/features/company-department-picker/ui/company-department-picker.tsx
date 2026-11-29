import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { useCompanyAccess } from "@/shared/api";
import { EnumSelect } from "@/shared/ui/enum-select";
import { Label } from "@/shared/ui/label";
import { companyDepartmentsQuery } from "../api/company-departments";

interface CompanyDepartmentPickerProps {
  id: string;
  value: string | null;
  onChange: (departmentPublicId: string | null) => void;
  disabled?: boolean;
}

const UNASSIGNED = "unassigned";

export function CompanyDepartmentPicker({
  id,
  value,
  onChange,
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

  const options = [
    { value: UNASSIGNED, label: t("departments.unassigned") },
    ...(departments.data?.items.map((department) => ({
      value: department.publicId,
      label: department.name,
    })) ?? []),
  ];

  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{t("departments.field.department")}</Label>
      <EnumSelect
        id={id}
        value={departments.data ? (value ?? UNASSIGNED) : undefined}
        placeholder={t(departments.isError ? "departments.unavailable" : "state.loading")}
        options={options}
        disabled={disabled || !departments.data}
        onValueChange={(next) => onChange(next === UNASSIGNED ? null : next)}
      />
    </div>
  );
}
