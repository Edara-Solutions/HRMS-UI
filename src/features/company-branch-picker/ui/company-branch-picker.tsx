import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { useCompanyAccess } from "@/shared/api";
import { EnumSelect } from "@/shared/ui/enum-select";
import { Label } from "@/shared/ui/label";
import { companyBranchesQuery } from "../api/company-branches";

interface CompanyBranchPickerProps {
  id: string;
  value: string | null;
  onChange: (branchPublicId: string | null) => void;
  disabled?: boolean;
}

const UNASSIGNED = "unassigned";

export function CompanyBranchPicker({ id, value, onChange, disabled }: CompanyBranchPickerProps) {
  const { t } = useTranslation("organization");
  const access = useCompanyAccess();
  const enabled = access.availability("GET /api/v1/company/branches").state === "enabled";
  const branches = useQuery({ ...companyBranchesQuery(access.user?.publicId ?? ""), enabled });
  if (!enabled) return null;

  const options = [
    { value: UNASSIGNED, label: t("branches.unassigned") },
    ...(branches.data?.items.map((branch) => ({
      value: branch.publicId,
      label: t("branches.pickerOption", branch),
    })) ?? []),
  ];

  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{t("branches.field.branch")}</Label>
      <EnumSelect
        id={id}
        value={branches.data ? (value ?? UNASSIGNED) : undefined}
        placeholder={t(branches.isError ? "branches.unavailable" : "state.loading")}
        options={options}
        disabled={disabled || !branches.data}
        onValueChange={(next) => onChange(next === UNASSIGNED ? null : next)}
      />
    </div>
  );
}
