import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";

import { useCompanyAccess } from "@/shared/api";
import { usePreferencesStore } from "@/shared/config";
import { entryName, type EntryNames } from "@/shared/i18n";
import { CatalogSelect, type HeldEntry } from "@/shared/ui/catalog-select";

import { companyLevelsQuery } from "../api/company-levels";

interface CompanyLevelPickerProps {
  id: string;
  value: string | null;
  onChange: (levelPublicId: string | null) => void;
  /** The level the employee holds now, so a deleted one still shows by name. */
  held?: (HeldEntry & EntryNames) | null;
  /** A translated message shown on the field when it needs the user's attention. */
  error?: string;
  disabled?: boolean;
  hint?: string;
}

/** Picks an active level or none, most junior first as the company ordered them. */
export function CompanyLevelPicker({
  id,
  value,
  onChange,
  held,
  error,
  disabled,
  hint,
}: CompanyLevelPickerProps) {
  const { t } = useTranslation("organization");
  const locale = usePreferencesStore((state) => state.locale);
  const access = useCompanyAccess();
  const enabled = access.availability("GET /api/v1/company/levels").state === "enabled";
  const levels = useQuery({ ...companyLevelsQuery(access.user?.publicId ?? ""), enabled });
  return (
    <CatalogSelect
      id={id}
      value={value}
      onChange={onChange}
      readable={enabled}
      options={levels.data?.items.map((entry) => ({
        value: entry.publicId,
        label: entryName(entry, locale),
      }))}
      failed={levels.isError}
      held={held && { ...held, name: entryName(held, locale) }}
      error={error}
      disabled={disabled}
      hint={hint}
      text={{
        label: t("levels.field.level"),
        none: t("levels.unassigned"),
        loading: t("state.loading"),
        unavailable: t("levels.unavailable"),
        deleted: t("catalog.deleted"),
        change: t("levels.change"),
        selectActive: t("levels.selectActive"),
      }}
    />
  );
}
