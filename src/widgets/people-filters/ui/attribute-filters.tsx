import { useQuery } from "@tanstack/react-query";
import { SlidersHorizontal } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { companyBranchesQuery } from "@/features/company-branch-picker";
import { companyDepartmentsQuery } from "@/features/company-department-picker";
import { companyShiftsQuery } from "@/features/company-shifts";
import { useCompanyAccess } from "@/shared/api";
import { usePreferencesStore } from "@/shared/config";
import { entryName, type EntryNames, sortByEntryName } from "@/shared/i18n";
import { Button } from "@/shared/ui/button";
import { Label } from "@/shared/ui/label";
import { SearchableSelect } from "@/shared/ui/searchable-select";

/** What the filters read from the address and write back to it. */
export interface Attributes {
  branch?: string;
  department?: string;
  shift?: string;
}

const ALL = "all";

interface FilterProps {
  id: string;
  label: string;
  value: string | undefined;
  entries: ReadonlyArray<EntryNames & { publicId: string }>;
  onChange: (publicId: string | undefined) => void;
  /** Says that all are shown, in place of a label above the box. */
  all?: string;
}

function Filter({ id, label, value, entries, onChange, all }: FilterProps) {
  const { t } = useTranslation("shift-assignments");
  const locale = usePreferencesStore((state) => state.locale);
  const [query, setQuery] = useState("");
  const options = [
    { value: ALL, label: all ?? t("all") },
    ...sortByEntryName(entries, locale).map((entry) => ({
      value: entry.publicId,
      label: entryName(entry, locale),
    })),
  ];
  const sought = query.trim().toLocaleLowerCase(locale);
  return (
    <div className={all ? "w-full sm:w-44" : "w-full space-y-1.5 sm:max-w-44 sm:min-w-0 sm:flex-1"}>
      <Label htmlFor={id} className={all ? "sr-only" : undefined}>
        {label}
      </Label>
      <SearchableSelect
        id={id}
        value={value ?? ALL}
        selectedLabel={options.find((option) => option.value === (value ?? ALL))?.label}
        options={options.filter((option) =>
          option.label.toLocaleLowerCase(locale).includes(sought),
        )}
        placeholder={t("all")}
        searchPlaceholder={t("filterSearch")}
        emptyText={t("filterNone")}
        onQueryChange={setQuery}
        onValueChange={(next) => onChange(next === ALL ? undefined : next)}
      />
    </div>
  );
}

interface AttributeFiltersProps {
  search: Attributes;
  onChange: (patch: Attributes) => void;
  /** Where the list can be narrowed by Shift. */
  byShift?: boolean;
  /** For a single row: the labels are only read out, and each box says that all are shown. */
  all?: { branch: string; department: string };
}

/** By Branch, Department and Shift, as far as they may be read. A phone folds them away. */
export function AttributeFilters({ search, onChange, byShift, all }: AttributeFiltersProps) {
  const { t } = useTranslation("shift-assignments");
  const access = useCompanyAccess();
  const identity = access.user?.publicId ?? "";
  const readsBranches = access.availability("GET /api/v1/company/branches").state === "enabled";
  const readsDepartments =
    access.availability("GET /api/v1/company/departments").state === "enabled";
  const readsShifts =
    byShift && access.availability("GET /api/v1/company/shifts").state === "enabled";
  const { data: branches } = useQuery({
    ...companyBranchesQuery(identity),
    enabled: readsBranches,
  });
  const { data: departments } = useQuery({
    ...companyDepartmentsQuery(identity),
    enabled: readsDepartments,
  });
  const { data: shifts } = useQuery({ ...companyShiftsQuery(identity), enabled: readsShifts });

  const [shown, setShown] = useState(false);
  const active = [search.branch, search.department, search.shift].filter(Boolean).length;

  return (
    <>
      {(readsBranches || readsDepartments || readsShifts) && (
        <Button
          intent="action"
          className="w-full sm:hidden"
          leadingIcon={<SlidersHorizontal aria-hidden="true" size={14} />}
          aria-expanded={shown}
          onClick={() => setShown(!shown)}
        >
          {active ? t("filtersActive", { count: active }) : t("filters")}
        </Button>
      )}
      <div className={shown ? "contents" : "contents max-sm:hidden"}>
        {readsBranches && (
          <Filter
            id="assignments-branch"
            label={t("branch")}
            value={search.branch}
            entries={branches?.items ?? []}
            onChange={(branch) => onChange({ branch })}
            all={all?.branch}
          />
        )}
        {readsDepartments && (
          <Filter
            id="assignments-department"
            label={t("department")}
            value={search.department}
            entries={departments?.items ?? []}
            onChange={(department) => onChange({ department })}
            all={all?.department}
          />
        )}
        {readsShifts && (
          <Filter
            id="assignments-shift"
            label={t("shift")}
            value={search.shift}
            entries={shifts?.items ?? []}
            onChange={(shift) => onChange({ shift })}
          />
        )}
      </div>
    </>
  );
}
