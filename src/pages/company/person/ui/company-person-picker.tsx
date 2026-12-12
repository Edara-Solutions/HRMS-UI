import { useQuery } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useCompanyAccess } from "@/shared/api";
import { CatalogSelect } from "@/shared/ui/catalog-select";
import { reportingCandidatesQuery } from "../api/reporting-candidates";

/** A Manager or HR contact as a user response embeds it. */
export interface HeldContact {
  publicId: string;
  firstName: string;
  lastName: string;
  former: boolean;
}

interface CompanyPersonPickerProps {
  id: string;
  /** Which contact this field names: its label and empty option follow. */
  role: "manager" | "hr";
  value: string | null;
  onChange: (publicId: string | null) => void;
  /** The person being edited, who can't be their own Manager or HR. */
  subjectPublicId: string;
  /** The contact held now, so one who has left still shows by name, flagged. */
  held?: HeldContact | null;
  /** Explains the field beside its label. */
  hint?: ReactNode;
  error?: string;
  disabled?: boolean;
}

/**
 * Picks a current employee as Manager or HR contact, or none. Someone held who has since left shows
 * by name with a Former employee badge and is never offered; HR reassigns them when ready.
 */
export function CompanyPersonPicker({
  id,
  role,
  value,
  onChange,
  subjectPublicId,
  held,
  hint,
  error,
  disabled,
}: CompanyPersonPickerProps) {
  const { t } = useTranslation("people");
  const access = useCompanyAccess();
  const enabled = access.availability("GET /api/v1/company/users").state === "enabled";
  const candidates = useQuery({
    ...reportingCandidatesQuery(access.user?.publicId ?? ""),
    enabled,
  });
  if (!enabled) return null;

  return (
    <CatalogSelect
      id={id}
      value={value}
      onChange={onChange}
      options={candidates.data
        ?.filter((candidate) => candidate.publicId !== subjectPublicId)
        .map((candidate) => ({ value: candidate.publicId, label: candidate.name }))}
      failed={candidates.isError}
      held={
        held
          ? {
              publicId: held.publicId,
              name: `${held.firstName} ${held.lastName}`,
              deleted: held.former,
            }
          : null
      }
      labelHint={hint}
      error={error}
      disabled={disabled}
      text={{
        label: t(`reporting.${role}.label`),
        none: t(`reporting.${role}.none`),
        loading: t("reporting.loading"),
        unavailable: t("reporting.unavailable"),
        deleted: t("reporting.former"),
        change: t("reporting.change"),
        selectActive: t("reporting.selectCurrent"),
      }}
    />
  );
}
