import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { useCompanyAccess } from "@/shared/api";
import { usePreferencesStore } from "@/shared/config";
import { entryName, sortByEntryName } from "@/shared/i18n";
import { EnumSelect } from "@/shared/ui/enum-select";
import { Label } from "@/shared/ui/label";
import { SearchableSelect } from "@/shared/ui/searchable-select";

import { companyShiftsQuery } from "../api/company-shifts";

/** Past this many Shifts, the list gets a search box. */
const SHORT_LIST = 6;
const NONE = "none";

interface CompanyShiftPickerProps {
  id: string;
  value: string | null;
  onChange: (shiftPublicId: string | null) => void;
  /** A translated line under the field saying what a choice here does. */
  hint: string;
  /** A translated line shown instead of the field when the Shifts cannot be loaded. */
  unavailable: string;
  /** A translated message shown on the field when it needs the user's attention. */
  error?: string;
  disabled?: boolean;
}

/**
 * Picks a Shift or none. Renders nothing for someone who may not read Shifts,
 * and in a Company that has none.
 */
export function CompanyShiftPicker({
  id,
  value,
  onChange,
  hint,
  unavailable,
  error,
  disabled,
}: CompanyShiftPickerProps) {
  const { t } = useTranslation("organization");
  const locale = usePreferencesStore((state) => state.locale);
  const access = useCompanyAccess();
  const enabled = access.availability("GET /api/v1/company/shifts").state === "enabled";
  const { data, isError, isPending } = useQuery({
    ...companyShiftsQuery(access.user?.publicId ?? ""),
    enabled,
  });
  const [query, setQuery] = useState("");

  if (!enabled) return null;
  if (isError && !data)
    return (
      <p role="status" className="text-xs text-[var(--color-text-muted)] sm:col-span-2">
        {unavailable}
      </p>
    );
  // A refused choice keeps the field, so that it can still be taken back.
  if (data?.items.length === 0 && !error) return null;

  const options = sortByEntryName(data?.items ?? [], locale).map((shift) => ({
    value: shift.publicId,
    label: entryName(shift, locale),
  }));
  const none = { value: NONE, label: t("shifts.pick.none") };
  const errorId = `${id}-error`;
  const hintId = `${id}-hint`;
  const describedBy = error ? `${errorId} ${hintId}` : hintId;
  const choose = (next: string) => onChange(next === NONE ? null : next);
  const sought = query.trim().toLocaleLowerCase(locale);

  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{t("shifts.pick.label")}</Label>
      {isPending ? (
        // Holds its place, so the buttons below do not move when the Shifts arrive.
        <EnumSelect
          id={id}
          value={undefined}
          placeholder={t("state.loading")}
          options={[]}
          onValueChange={choose}
          disabled
          aria-describedby={hintId}
        />
      ) : options.length > SHORT_LIST ? (
        <SearchableSelect
          id={id}
          value={value ?? NONE}
          selectedLabel={
            [none, ...options].find((option) => option.value === (value ?? NONE))?.label
          }
          options={[none, ...options].filter((option) =>
            option.label.toLocaleLowerCase(locale).includes(sought),
          )}
          placeholder={none.label}
          searchPlaceholder={t("shifts.pick.search")}
          emptyText={t("shifts.pick.noMatch")}
          onQueryChange={setQuery}
          onValueChange={(next) => choose(next ?? NONE)}
          disabled={disabled}
          aria-invalid={error !== undefined}
          aria-describedby={describedBy}
        />
      ) : (
        <EnumSelect
          id={id}
          value={value ?? NONE}
          options={[none, ...options]}
          onValueChange={choose}
          disabled={disabled}
          aria-invalid={error !== undefined}
          aria-describedby={describedBy}
        />
      )}
      {error && (
        <p id={errorId} className="text-xs text-[var(--color-danger)]">
          {error}
        </p>
      )}
      <p id={hintId} className="text-xs text-[var(--color-text-muted)]">
        {hint}
      </p>
    </div>
  );
}
