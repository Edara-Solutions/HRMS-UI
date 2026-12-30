import { useState } from "react";
import { useTranslation } from "react-i18next";

import { Problem, useShiftWords } from "@/features/company-shifts";
import type { companyOrganizationOperations, OperationResult } from "@/shared/api";
import { usePreferencesStore } from "@/shared/config";
import { entryName, sortByEntryName } from "@/shared/i18n";
import { cn } from "@/shared/lib/cn";
import { Label } from "@/shared/ui/label";
import { SearchableSelect } from "@/shared/ui/searchable-select";

type Shift = OperationResult<typeof companyOrganizationOperations.listShifts>["items"][number];

/** Past this many Shifts, they are searched instead of all shown. */
const SHORT_LIST = 6;

interface ShiftChoiceProps {
  shifts: Shift[];
  value: string | null;
  onChange: (shiftPublicId: string) => void;
  problem: string | null;
  disabled: boolean;
}

/** Picks the Shift, each said with its days and hours. */
export function ShiftChoice({ shifts, value, onChange, problem, disabled }: ShiftChoiceProps) {
  const { t } = useTranslation("shift-assignments");
  const words = useShiftWords();
  const locale = usePreferencesStore((state) => state.locale);
  const [query, setQuery] = useState("");
  const sorted = sortByEntryName(shifts, locale);
  const chosen = sorted.find((shift) => shift.publicId === value);

  if (sorted.length > SHORT_LIST) {
    const sought = query.trim().toLocaleLowerCase(locale);
    return (
      <div className="space-y-1.5">
        <Label htmlFor="assign-shift">{t("panel.shift")}</Label>
        <SearchableSelect
          id="assign-shift"
          value={value ?? undefined}
          selectedLabel={chosen && entryName(chosen, locale)}
          options={sorted
            .map((shift) => ({ value: shift.publicId, label: entryName(shift, locale) }))
            .filter((option) => option.label.toLocaleLowerCase(locale).includes(sought))}
          placeholder={t("panel.shiftChoose")}
          searchPlaceholder={t("panel.shiftSearch")}
          emptyText={t("filterNone")}
          onQueryChange={setQuery}
          onValueChange={(next) => next && onChange(next)}
          disabled={disabled}
          aria-invalid={problem !== null}
        />
        {chosen && (
          <p className="text-xs text-[var(--color-text-muted)]">
            {words.pattern(chosen.days, chosen.repeats)}
          </p>
        )}
        {problem && <Problem>{problem}</Problem>}
      </div>
    );
  }

  return (
    <fieldset disabled={disabled} className="min-w-0 space-y-1.5">
      <legend className="mb-1.5 text-sm font-semibold">{t("panel.shift")}</legend>
      {sorted.map((shift) => (
        <label
          key={shift.publicId}
          className={cn(
            "flex cursor-pointer items-start gap-2.5 rounded-[var(--radius-md)] border px-3 py-2 transition-colors duration-[var(--motion-fast)] has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-[var(--color-primary)]",
            value === shift.publicId
              ? "border-[var(--color-primary)] bg-[var(--color-primary-soft)]"
              : "border-[var(--color-border)] hover:bg-[var(--color-surface-2)]",
          )}
        >
          <input
            type="radio"
            name="assign-shift"
            className="mt-0.5 accent-[var(--color-primary)]"
            checked={value === shift.publicId}
            onChange={() => onChange(shift.publicId)}
          />
          <span className="min-w-0 flex-1">
            <span className="block break-words text-[13px] font-semibold">
              <bdi>{entryName(shift, locale)}</bdi>
            </span>
            <span className="block text-xs text-[var(--color-text-muted)]">
              {words.pattern(shift.days, shift.repeats)}
            </span>
          </span>
        </label>
      ))}
      {problem && <Problem>{problem}</Problem>}
    </fieldset>
  );
}
