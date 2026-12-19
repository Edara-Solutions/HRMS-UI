import { useQuery } from "@tanstack/react-query";
import { type ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";

import { useCompanyAccess } from "@/shared/api";
import { useDebouncedValue } from "@/shared/lib/use-debounced-value";
import { Badge } from "@/shared/ui/badge";
import { Label } from "@/shared/ui/label";
import { SearchableSelect } from "@/shared/ui/searchable-select";

import { reportingCandidatesQuery } from "../api/reporting-candidates";

const NONE = "none";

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
 * Picks a current employee as Manager or HR contact, or none, searching the roster on the server so
 * any Company size works. Someone held who has since left shows by name with a Former employee
 * badge and is never offered; HR reassigns them when ready.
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
  const [query, setQuery] = useState("");
  const search = useDebouncedValue(query.trim(), 250);
  // The name of whoever was picked here, since the next search's matches may not include them.
  const [picked, setPicked] = useState<{ publicId: string; name: string } | null>(null);
  const candidates = useQuery({
    ...reportingCandidatesQuery(access.user?.publicId ?? "", search),
    enabled,
  });
  if (!enabled) return null;

  const heldName = held ? `${held.firstName} ${held.lastName}` : undefined;
  const holdsFormer = held?.former === true && value === held.publicId;
  const heldId = `${id}-held`;
  const errorId = `${id}-error`;
  const options = (candidates.data ?? [])
    .filter((candidate) => candidate.publicId !== subjectPublicId)
    .map((candidate) => ({ value: candidate.publicId, label: candidate.name }));
  let selectedLabel: string | undefined;
  if (value === null) selectedLabel = t(`reporting.${role}.none`);
  else if (value === picked?.publicId) selectedLabel = picked.name;
  else if (value === held?.publicId && !holdsFormer) selectedLabel = heldName;
  let placeholder = t("reporting.loading");
  if (candidates.isError) placeholder = t("reporting.unavailable");
  else if (holdsFormer) placeholder = error ? t("reporting.selectCurrent") : t("reporting.change");
  const describedBy = [holdsFormer ? heldId : null, error ? errorId : null]
    .filter((part) => part !== null)
    .join(" ");

  function choose(next: string | undefined) {
    if (next === undefined || next === NONE) {
      onChange(null);
      return;
    }
    const option = options.find((candidate) => candidate.value === next);
    if (option) setPicked({ publicId: option.value, name: option.label });
    onChange(next);
  }

  return (
    <div className="space-y-1.5">
      <div className="flex items-center gap-1.5">
        <Label htmlFor={id}>{t(`reporting.${role}.label`)}</Label>
        {hint}
      </div>
      {holdsFormer && (
        <p id={heldId} className="flex min-w-0 flex-wrap items-center gap-2 text-sm">
          <span className="break-words">{heldName}</span>
          <Badge>{t("reporting.former")}</Badge>
        </p>
      )}
      <SearchableSelect
        id={id}
        value={holdsFormer ? undefined : (value ?? NONE)}
        selectedLabel={selectedLabel}
        options={[{ value: NONE, label: t(`reporting.${role}.none`) }, ...options]}
        placeholder={placeholder}
        searchPlaceholder={t("reporting.search")}
        emptyText={t("reporting.noMatch")}
        onQueryChange={setQuery}
        onValueChange={choose}
        disabled={disabled || candidates.data === undefined}
        aria-invalid={error !== undefined}
        aria-describedby={describedBy || undefined}
      />
      {error && (
        <p id={errorId} className="text-xs text-[var(--color-danger)]">
          {error}
        </p>
      )}
    </div>
  );
}
