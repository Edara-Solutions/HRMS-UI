import { Search } from "lucide-react";
import { useTranslation } from "react-i18next";

import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";

import { isFiltered, quickFilters, type ShiftAssignmentsSearch } from "../model/page-search";
import { AttributeFilters } from "./attribute-filters";
import { useTypedSearch } from "./use-typed-search";

interface PeopleFiltersProps {
  search: ShiftAssignmentsSearch;
  counts: { noSchedule: number; endsSoon: number } | undefined;
  total: number | undefined;
  /** Writes to the address and starts again at the first page. */
  onChange: (patch: Partial<ShiftAssignmentsSearch>, replace?: boolean) => void;
}

export function PeopleFilters({ search, counts, total, onChange }: PeopleFiltersProps) {
  const { t } = useTranslation("shift-assignments");
  const typed = useTypedSearch(search.q ?? "", (q) => onChange({ q: q || undefined }, true));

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
            aria-label={t("search")}
            placeholder={t("search")}
            value={typed.draft}
            onChange={(event) => typed.type(event.target.value)}
          />
        </div>
        <AttributeFilters search={search} onChange={onChange} />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <div role="group" aria-label={t("onlyGroup")} className="flex flex-wrap gap-2">
          {quickFilters.map((only) => {
            const key = only === "no-schedule" ? "noSchedule" : "endsSoon";
            return (
              <Button
                key={only}
                intent="action"
                size="sm"
                pressed={search.only === only}
                onClick={() => onChange({ only: search.only === only ? undefined : only })}
              >
                {t(`only.${key}`, { count: counts?.[key] ?? 0 })}
              </Button>
            );
          })}
        </div>
        {isFiltered(search) && (
          <Button
            intent="utility"
            onClick={() => {
              typed.clear();
              onChange({
                q: undefined,
                branch: undefined,
                department: undefined,
                shift: undefined,
                only: undefined,
              });
            }}
          >
            {t("list.clear")}
          </Button>
        )}
        {total !== undefined && (
          <p role="status" className="text-xs text-[var(--color-text-muted)]">
            {t("found", { count: total })}
          </p>
        )}
      </div>
    </div>
  );
}
