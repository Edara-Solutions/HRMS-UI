import { Search } from "lucide-react";
import { useTranslation } from "react-i18next";

import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { AttributeFilters, useTypedSearch } from "@/widgets/people-filters";

import type { EmployeeSchedulesSearch } from "../model/employee-search";

interface ScheduleFiltersProps {
  search: EmployeeSchedulesSearch;
  onChange: (patch: Partial<EmployeeSchedulesSearch>) => void;
}

export const isFiltered = ({ q, branch, department, only }: EmployeeSchedulesSearch) =>
  Boolean(q || branch || department || only);

export const noFilters = {
  q: undefined,
  branch: undefined,
  department: undefined,
  only: undefined,
} as const;

const quick = [
  ["no-schedule", "all.noSchedule"],
  ["ends-soon", "all.endsSoon"],
] as const;

export function ScheduleFilters({ search, onChange }: ScheduleFiltersProps) {
  const { t } = useTranslation(["schedule", "shift-assignments"]);
  const typed = useTypedSearch(search.q ?? "", (q) => onChange({ q: q || undefined }));
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end gap-3 sm:flex-nowrap">
        <div className="relative w-full sm:max-w-60 sm:min-w-0 sm:flex-[1.3]">
          <Search
            aria-hidden="true"
            size={14}
            className="pointer-events-none absolute start-2.5 top-2.5 text-[var(--color-text-muted)]"
          />
          <Input
            type="search"
            maxLength={100}
            className="ps-8"
            aria-label={t("shift-assignments:search")}
            placeholder={t("shift-assignments:search")}
            value={typed.draft}
            onChange={(event) => typed.type(event.target.value)}
          />
        </div>
        <AttributeFilters search={search} onChange={onChange} />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <div role="group" aria-label={t("shift-assignments:onlyGroup")} className="flex gap-2">
          {quick.map(([only, words]) => (
            <Button
              key={only}
              intent="action"
              size="sm"
              pressed={search.only === only}
              onClick={() => onChange({ only: search.only === only ? undefined : only })}
            >
              {t(words)}
            </Button>
          ))}
        </div>
        {isFiltered(search) && (
          <Button
            intent="utility"
            onClick={() => {
              typed.clear();
              onChange(noFilters);
            }}
          >
            {t("shift-assignments:list.clear")}
          </Button>
        )}
      </div>
    </div>
  );
}
