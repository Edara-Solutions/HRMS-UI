import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { usePreferencesStore } from "@/shared/config";
import { entryName } from "@/shared/i18n";
import { Button } from "@/shared/ui/button";

export interface HolidayBranchChoice {
  publicId: string;
  name: string;
  nameLanguage: "en" | "ar";
  secondName: string | null;
  deleted?: boolean;
}

interface WhoFieldsProps {
  /** Names the list of Branches, for the focus to be put on it. */
  id: string;
  wholeCompany: boolean;
  selected: readonly string[];
  /** Null when Branches may not be viewed. */
  choices: readonly HolidayBranchChoice[] | null;
  disabled?: boolean;
  error?: ReactNode;
  onChange: (change: { wholeCompany?: boolean; branches?: readonly string[] }) => void;
}

/** Who has a holiday off: the whole Company, or chosen Branches. */
export function WhoFields({
  id,
  wholeCompany,
  selected,
  choices,
  disabled = false,
  error,
  onChange,
}: WhoFieldsProps) {
  const { t } = useTranslation("holidays");
  const locale = usePreferencesStore((state) => state.locale);
  return (
    <fieldset className="min-w-0 space-y-2">
      <legend className="mb-2 text-sm font-medium">{t("field.who")}</legend>
      <div className="flex gap-1">
        {([true, false] as const).map((all) => (
          <Button
            key={String(all)}
            intent="toggle"
            size="sm"
            pressed={wholeCompany === all}
            // Without the list, only Branches already held can be gone back to.
            disabled={
              disabled || (!all && choices === null && wholeCompany && selected.length === 0)
            }
            onClick={() => onChange({ wholeCompany: all })}
          >
            {t(all ? "who.all" : "who.some")}
          </Button>
        ))}
      </div>
      {choices === null && (
        <p className="text-xs text-[var(--color-text-muted)]">{t("noBranches")}</p>
      )}
      {!wholeCompany && (
        <div id={id} tabIndex={-1} className="flex flex-wrap gap-1.5">
          {choices?.map((branch) => (
            <Button
              key={branch.publicId}
              variant="secondary"
              size="sm"
              pressed={selected.includes(branch.publicId)}
              disabled={disabled}
              className="h-auto min-h-8 whitespace-normal py-1.5"
              onClick={() =>
                onChange({
                  branches: selected.includes(branch.publicId)
                    ? selected.filter((chosen) => chosen !== branch.publicId)
                    : [...selected, branch.publicId],
                })
              }
            >
              {branch.deleted
                ? t("branchDeleted", { name: entryName(branch, locale) })
                : entryName(branch, locale)}
            </Button>
          ))}
        </div>
      )}
      {error}
    </fieldset>
  );
}
